// Henter PetXL-ordre fra en epostkonto (IMAP) og legger PDF-vedleggene i portalens innboks.
// Godkjente eposter flyttes til mappen «Wovv-importert», andre til «Wovv-avvist».
// Ingenting slettes fra epostkontoen.
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { ImapFlow } from "imapflow";
import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import { getDocumentsBucket, getRawDb } from "../db";

const IMPORTED = "Wovv-importert";
const REJECTED = "Wovv-avvist";
const MAX_PDF = 10 * 1024 * 1024;

export type InboxConfig = { host: string; port: number; user: string; password: string; allowed: string[] };

export function inboxConfig(): InboxConfig | null {
  const user = process.env.WOVV_IMAP_USER || "";
  const password = process.env.WOVV_IMAP_PASSWORD || "";
  if (!user || !password) return null;
  return {
    host: process.env.WOVV_IMAP_HOST || "imap.hostinger.com",
    port: Number(process.env.WOVV_IMAP_PORT || 993),
    user,
    password,
    allowed: (process.env.WOVV_INBOX_ALLOWED_SENDERS || "")
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}

export function inboxAddress(): string | null {
  return process.env.WOVV_IMAP_USER || null;
}

function firstAddress(a: AddressObject | AddressObject[] | undefined): { address: string; name: string } {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return { address: String(v?.address || "").toLowerCase(), name: String(v?.name || "") };
}

/** Sjekker at avsenderen er verifisert av mottakerserveren (DMARC, DKIM eller SPF for avsenderdomenet). */
export function senderVerified(mail: ParsedMail, address: string): boolean | null {
  const domain = address.split("@")[1] || "";
  const raw = mail.headerLines.filter((h) => h.key === "authentication-results").map((h) => h.line.toLowerCase());
  if (!raw.length) return null;
  const text = raw.join("\n");
  if (/\bdmarc=pass\b/.test(text)) return true;
  const dkim = [...text.matchAll(/dkim=pass[^;]*?header\.(?:d|i)=@?([a-z0-9.-]+)/g)].map((m) => m[1]);
  if (dkim.some((d) => d === domain || d.endsWith("." + domain) || domain.endsWith("." + d))) return true;
  const spf = [...text.matchAll(/spf=pass[^;]*?smtp\.mailfrom=(?:[^@\s;]*@)?([a-z0-9.-]+)/g)].map((m) => m[1]);
  if (spf.some((d) => d === domain)) return true;
  return false;
}

function isPdf(buf: Buffer) {
  return buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-";
}

type Outcome = "imported" | "rejected" | "duplicate";

export async function storeMessage(mail: ParsedMail, cfg: Pick<InboxConfig, "allowed">): Promise<Outcome> {
  const from = firstAddress(mail.from);
  const verified = senderVerified(mail, from.address);
  if (!from.address || !cfg.allowed.includes(from.address) || verified === false) return "rejected";
  const db = getRawDb().raw;
  const messageId =
    mail.messageId ||
    "sha256:" + createHash("sha256").update(`${from.address}|${mail.subject}|${mail.date?.getTime()}`).digest("hex");
  if (db.prepare("SELECT 1 FROM inbox_messages WHERE message_id=?").get(messageId)) return "duplicate";
  const id = randomUUID();
  const now = Date.now();
  const files: { id: string; name: string; bytes: number; sha256: string; key: string }[] = [];
  const bucket = getDocumentsBucket();
  try {
    for (const att of mail.attachments || []) {
      const buf = att.content as Buffer;
      const looksPdf = /pdf/i.test(att.contentType || "") || /\.pdf$/i.test(att.filename || "");
      if (!looksPdf || !isPdf(buf) || buf.length > MAX_PDF) continue;
      const fid = randomUUID();
      const key = `inbox/${id}/${fid}`;
      await bucket.put(key, buf, { httpMetadata: { contentType: "application/pdf" } });
      const name = (att.filename || "vedlegg.pdf").replace(/[\u0000-\u001f/\\]/g, "_").slice(0, 200);
      files.push({ id: fid, name, bytes: buf.length, sha256: createHash("sha256").update(buf).digest("hex"), key });
    }
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "INSERT INTO inbox_messages(id,message_id,from_address,from_name,subject,received_at,verified,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'new',?,?)",
      ).run(id, messageId, from.address, from.name.slice(0, 200), String(mail.subject || "").slice(0, 300), mail.date?.getTime() || now, verified ? 1 : 0, now, now);
      for (const f of files)
        db.prepare("INSERT INTO inbox_attachments(id,inbox_id,name,mime,bytes,sha256,object_key,created_at) VALUES(?,?,?,?,?,?,?,?)").run(
          f.id, id, f.name, "application/pdf", f.bytes, f.sha256, f.key, now,
        );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  } catch (e) {
    await bucket.delete(files.map((f) => f.key)).catch(() => {});
    throw e;
  }
  return "imported";
}

function setState(ok: boolean, error = "") {
  const now = Date.now();
  getRawDb()
    .raw.prepare("UPDATE inbox_state SET last_poll_at=?, last_ok_at=CASE WHEN ? THEN ? ELSE last_ok_at END, last_error=? WHERE id=1")
    .run(now, ok ? 1 : 0, now, error.slice(0, 500));
}

export function inboxState(): { last_poll_at: number | null; last_ok_at: number | null; last_error: string } {
  return getRawDb().raw.prepare("SELECT last_poll_at,last_ok_at,last_error FROM inbox_state WHERE id=1").get() as never;
}

let running: Promise<{ imported: number; rejected: number }> | null = null;

export function pollInbox(): Promise<{ imported: number; rejected: number }> {
  if (running) return running;
  running = doPoll().finally(() => {
    running = null;
  });
  return running;
}

async function doPoll() {
  const cfg = inboxConfig();
  if (!cfg) return { imported: 0, rejected: 0 };
  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 993,
    auth: { user: cfg.user, pass: cfg.password },
    logger: false,
  });
  let imported = 0, rejected = 0;
  try {
    await client.connect();
    const existing = new Set((await client.list()).map((m) => m.path));
    for (const box of [IMPORTED, REJECTED]) if (!existing.has(box)) await client.mailboxCreate(box).catch(() => {});
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = ((await client.search({ all: true }, { uid: true })) || []).slice(0, 50);
      for (const uid of uids) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const mail = await simpleParser(msg.source);
        const outcome = await storeMessage(mail, cfg);
        if (outcome === "rejected") rejected++;
        else if (outcome === "imported") imported++;
        await client.messageMove(String(uid), outcome === "rejected" ? REJECTED : IMPORTED, { uid: true });
      }
    } finally {
      lock.release();
    }
    await client.logout();
    setState(true);
  } catch (e) {
    try { client.close(); } catch {}
    const msg = e instanceof Error ? e.message : String(e);
    setState(false, /auth|login|credentials/i.test(msg) ? "Innlogging til epostkontoen feilet. Sjekk brukernavn og passord." : msg);
    throw e;
  }
  return { imported, rejected };
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startInboxPolling() {
  if (timer || !inboxConfig()) return;
  const seconds = Math.max(60, Number(process.env.WOVV_INBOX_POLL_SECONDS || 120));
  const tick = () => void pollInbox().catch((e) => console.error("Innboks: henting feilet", e instanceof Error ? e.message : e));
  setTimeout(tick, 10_000);
  timer = setInterval(tick, seconds * 1000);
  timer.unref?.();
}
