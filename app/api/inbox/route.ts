import { NextRequest, NextResponse } from "next/server";
import { getChatGPTUser } from "../../chatgpt-auth";
import { getDocumentsBucket, getRawDb } from "../../../db";
import { auditStatement } from "../../portal-server";
import { inboxAddress, inboxConfig, inboxState, pollInbox } from "../../../lib/inbox-poll";
import { pollShipmondo, shipmondoConfig, shipmondoState } from "../../../lib/shipmondo";

type Row = {
  id: string; from_address: string; from_name: string; subject: string; received_at: number;
  verified: number; status: string; order_id: string | null; handled_by: string; updated_at: number;
  source: string; payload: string | null;
};

function list(status: string) {
  const db = getRawDb().raw;
  const rows = db
    .prepare(
      `SELECT id,from_address,from_name,subject,received_at,verified,status,order_id,handled_by,updated_at,source,payload FROM inbox_messages WHERE status=? ORDER BY received_at ${status === "new" ? "ASC" : "DESC"} LIMIT 200`,
    )
    .all(status) as Row[];
  const atts = db.prepare("SELECT id,inbox_id,name,bytes FROM inbox_attachments WHERE inbox_id=? ORDER BY name");
  return rows.map((r) => ({ ...r, payload: r.payload ? JSON.parse(r.payload) : null, attachments: atts.all(r.id) }));
}

function counts() {
  const rows = getRawDb().raw.prepare("SELECT status,COUNT(*) AS n FROM inbox_messages GROUP BY status").all() as { status: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
}

export async function GET(request: NextRequest) {
  if (!(await getChatGPTUser())) return NextResponse.json({ error: "Logg inn først." }, { status: 401 });
  const p = request.nextUrl.searchParams;
  const attId = p.get("attachment");
  if (attId) {
    const row = getRawDb().raw.prepare("SELECT name,object_key FROM inbox_attachments WHERE id=?").get(attId) as { name: string; object_key: string } | undefined;
    if (!row) return NextResponse.json({ error: "Vedlegget finnes ikke." }, { status: 404 });
    const obj = await getDocumentsBucket().get(row.object_key);
    if (!obj) return NextResponse.json({ error: "Vedlegget er ikke tilgjengelig." }, { status: 404 });
    return new Response(obj.body, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${p.get("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }
  if (p.get("summary")) return NextResponse.json({ counts: counts() });
  const cfg = inboxConfig();
  const sm = shipmondoConfig();
  // Henter nytt når innboksen åpnes, hvis det er en stund siden sist.
  if (p.get("refresh")) {
    const st = inboxState(), ss = shipmondoState();
    await Promise.all([
      cfg && (!st.last_poll_at || Date.now() - st.last_poll_at > 30_000) ? pollInbox().catch(() => {}) : null,
      sm?.enabled && (!ss.last_poll_at || Date.now() - ss.last_poll_at > 60_000) ? pollShipmondo().catch(() => {}) : null,
    ]);
  }
  const status = ["new", "done", "archived"].includes(p.get("status") || "") ? p.get("status")! : "new";
  return NextResponse.json({
    configured: !!cfg || !!sm?.enabled,
    emailConfigured: !!cfg,
    shipmondo: sm ? { enabled: sm.enabled, startDate: sm.startDate, state: shipmondoState() } : null,
    address: inboxAddress(),
    allowed: cfg?.allowed ?? [],
    state: inboxState(),
    counts: counts(),
    messages: list(status),
  });
}

export async function POST(request: NextRequest) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: "Logg inn først." }, { status: 401 });
  let body: { action?: string; id?: string; orderId?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 }); }
  if (body.action === "check") {
    const email = inboxConfig(), sm = shipmondoConfig();
    if (!email && !sm?.enabled) return NextResponse.json({ error: "Innboksen er ikke koblet til epost eller Shipmondo." }, { status: 409 });
    const errors: string[] = [];
    let imported = 0, rejected = 0, orders = 0;
    if (email) try { const r = await pollInbox(); imported = r.imported; rejected = r.rejected; } catch { errors.push("Epost: " + (inboxState().last_error || "kunne ikke hentes")); }
    if (sm?.enabled) try { orders = (await pollShipmondo()).imported; } catch { errors.push("Shipmondo: " + (shipmondoState().last_error || "kunne ikke hentes")); }
    if (errors.length && !imported && !orders) return NextResponse.json({ error: errors.join(" · ") }, { status: 502 });
    return NextResponse.json({ ok: true, imported, rejected, orders, errors });
  }
  const db = getRawDb();
  const row = typeof body.id === "string" ? (db.raw.prepare("SELECT id,subject,status FROM inbox_messages WHERE id=?").get(body.id) as { id: string; subject: string; status: string } | undefined) : undefined;
  if (!row) return NextResponse.json({ error: "Eposten finnes ikke." }, { status: 404 });
  const now = Date.now();
  if (body.action === "done") {
    if (typeof body.orderId !== "string" || !db.raw.prepare("SELECT 1 FROM orders WHERE id=?").get(body.orderId))
      return NextResponse.json({ error: "Ordren finnes ikke." }, { status: 400 });
    await db.batch([
      db.prepare("UPDATE inbox_messages SET status='done',order_id=?,handled_by=?,updated_at=? WHERE id=?").bind(body.orderId, user.displayName, now, row.id),
      auditStatement(user, "order", body.orderId, "Lest inn fra innboks", row.subject || "(uten emne)"),
    ]);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "archive" || body.action === "restore") {
    const status = body.action === "archive" ? "archived" : "new";
    db.raw.prepare("UPDATE inbox_messages SET status=?,handled_by=?,updated_at=? WHERE id=?").run(status, user.displayName, now, row.id);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Ukjent handling." }, { status: 400 });
}
