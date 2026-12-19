// Nattlig kryptert sikkerhetskopi til Google Drive, med automatisk opprydding.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { dataDir, getRawDb } from "../db";
import { buildBackup } from "../app/backup-server";
import { encryptBackup } from "./backup-crypto";
import { deleteFile, driveConnected, listBackups, uploadFile, type DriveFile } from "./google-drive";
import { getSetting, setSetting } from "./settings";
import { sendAlert } from "./mailer";

const osloDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const osloHour = (d = new Date()) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", hourCycle: "h23" }).format(d));

export function backupPassword(): string | null {
  return getSetting("backup.password");
}

export function backupStatus() {
  return {
    connected: driveConnected(),
    hasPassword: !!backupPassword(),
    lastOkAt: Number(getSetting("backup.lastOkAt") || 0) || null,
    lastOkName: getSetting("backup.lastOkName") || "",
    lastOkBytes: Number(getSetting("backup.lastOkBytes") || 0),
    lastErrorAt: Number(getSetting("backup.lastErrorAt") || 0) || null,
    lastError: getSetting("backup.lastError") || "",
    alertEmail: getSetting("backup.alertEmail") || "",
  };
}

/** Behold de 7 nyeste, pluss den nyeste fra hver av de 8 siste ukene. */
export function filesToDelete(files: DriveFile[], now = new Date()): DriveFile[] {
  const sorted = [...files].sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  const keep = new Set(sorted.slice(0, 7).map((f) => f.id));
  const weekKey = (iso: string) => {
    const d = new Date(iso);
    const day = (d.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
    return monday.toISOString().slice(0, 10);
  };
  const cutoff = now.getTime() - 8 * 7 * 86400_000;
  const seenWeeks = new Set<string>();
  for (const f of sorted) {
    if (Date.parse(f.createdTime) < cutoff) continue;
    const w = weekKey(f.createdTime);
    if (!seenWeeks.has(w)) { seenWeeks.add(w); keep.add(f.id); }
  }
  return sorted.filter((f) => !keep.has(f.id) && /^wovv-.*\.wovvbak$/.test(f.name));
}

let running: Promise<{ name: string; bytes: number; deleted: number }> | null = null;
export function runBackup(): Promise<{ name: string; bytes: number; deleted: number }> {
  if (running) return running;
  running = doBackup().finally(() => { running = null; });
  return running;
}

async function doBackup() {
  try {
    const password = backupPassword();
    if (!driveConnected()) throw new Error("Google Drive er ikke koblet til.");
    if (!password) throw new Error("Passord for sikkerhetskopien mangler.");
    const { bundle } = await buildBackup();
    // Fullt øyeblikksbilde av databasen også (brukere, innstillinger, innboks).
    const snap = path.join(dataDir(), `snapshot-${process.pid}.sqlite`);
    fs.rmSync(snap, { force: true });
    getRawDb().raw.exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`);
    const sqlite = fs.readFileSync(snap).toString("base64");
    fs.rmSync(snap, { force: true });
    const plain = Buffer.from(JSON.stringify({ format: "wovv-backup-1", createdAt: Date.now(), bundle, sqlite }));
    const encrypted = encryptBackup(plain, password);
    const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "_").replace(":", "");
    const name = `wovv-${stamp}.wovvbak`;
    const up = await uploadFile(name, encrypted);
    let deleted = 0;
    try {
      for (const f of filesToDelete(await listBackups())) { await deleteFile(f.id); deleted++; }
    } catch (e) { console.error("Sikkerhetskopi: opprydding feilet", e instanceof Error ? e.message : e); }
    setSetting("backup.lastOkAt", String(Date.now()));
    setSetting("backup.lastOkDay", osloDay());
    setSetting("backup.lastOkName", name);
    setSetting("backup.lastOkBytes", String(up.size));
    setSetting("backup.lastError", "");
    return { name, bytes: up.size, deleted };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    setSetting("backup.lastErrorAt", String(Date.now()));
    setSetting("backup.lastError", msg.slice(0, 500));
    const to = getSetting("backup.alertEmail");
    const lastAlert = getSetting("backup.lastAlertDay");
    if (to && lastAlert !== osloDay()) {
      setSetting("backup.lastAlertDay", osloDay());
      await sendAlert(to, "Wovv-portalen: sikkerhetskopien feilet", `Nattens sikkerhetskopi til Google Drive feilet:\n\n${msg}\n\nSjekk Innstillinger i portalen: https://wovv.soelandnet.com/innstillinger`).catch((err) =>
        console.error("Sikkerhetskopi: varsel kunne ikke sendes", err instanceof Error ? err.message : err));
    }
    throw e;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startBackupSchedule() {
  if (timer) return;
  const tick = () => {
    if (!driveConnected() || !backupPassword()) return;
    const hour = osloHour();
    if (hour < 3 || hour >= 7) return; // mellom kl. 03 og 07 norsk tid
    if (getSetting("backup.lastOkDay") === osloDay()) return;
    const lastErr = Number(getSetting("backup.lastErrorAt") || 0);
    if (Date.now() - lastErr < 45 * 60_000) return; // vent litt mellom nye forsøk
    void runBackup().catch((e) => console.error("Sikkerhetskopi feilet", e instanceof Error ? e.message : e));
  };
  setTimeout(tick, 30_000);
  timer = setInterval(tick, 10 * 60_000);
  timer.unref?.();
}
