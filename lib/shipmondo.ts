// Henter nye salgsordrer fra Wovv sin Shipmondo-konto og legger dem i portalens innboks.
// Bare ordrenummer, dato, beløp og varelinjer lagres – ingen kundeopplysninger.
import "server-only";
import { randomUUID } from "node:crypto";
import { getRawDb } from "../db";
import { getSetting, setSetting } from "./settings";

export type ShipmondoConfig = { user: string; key: string; startDate: string; enabled: boolean };
export type ShipmondoDraft = {
  shipmondoId: number;
  orderNumber: string;
  orderDate: string;
  status: string;
  currency: string;
  totalInclVatOre: number;
  shippingInclVatOre: number;
  lines: { sku: string; name: string; quantity: number }[];
  otherLines: { type: string; name: string; amountInclVatOre: number }[];
};

const BASE = () => (process.env.WOVV_SHIPMONDO_BASE || "https://app.shipmondo.com/api/public/v3").replace(/\/$/, "");

export function shipmondoConfig(): ShipmondoConfig | null {
  const user = getSetting("shipmondo.user");
  const key = getSetting("shipmondo.key");
  if (!user || !key) return null;
  return { user, key, startDate: getSetting("shipmondo.startDate") || "2026-12-18", enabled: getSetting("shipmondo.enabled") !== "0" };
}

/** Start på dagen i norsk tid, som UTC ISO-streng. */
export function osloDayStartIso(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const osloHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", hourCycle: "h23" }).format(guess));
  return new Date(guess - osloHour * 3600_000).toISOString();
}

const osloDate = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

const ore = (v: unknown) => {
  const n = Number(String(v ?? "0").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

type SmLine = { line_type?: string; item_sku?: string; item_name?: string; quantity?: number | string; amount_including_vat?: number | string; currency_code?: string };
type SmOrder = { id: number; order_id?: string; ordered_at?: string; created_at?: string; order_status?: string; order_lines?: SmLine[] };

/** Ordrenummer fra Shipmondo vises med #-prefiks, f.eks. #1001. */
export const withHash = (n: string) => { const t = n.trim(); return t.startsWith("#") ? t : "#" + t; };

const SHIPPING = new Set(["shipping", "shipping_fee", "freight"]);
const FEES = new Set(["payment_fee", "fee", "gift_card", "giftcard"]);

export function toDraft(o: SmOrder): ShipmondoDraft {
  const lines: ShipmondoDraft["lines"] = [];
  const otherLines: ShipmondoDraft["otherLines"] = [];
  let total = 0, shipping = 0, currency = "";
  for (const l of o.order_lines || []) {
    const type = String(l.line_type || "item").toLowerCase();
    const amount = ore(l.amount_including_vat);
    currency ||= String(l.currency_code || "");
    if (SHIPPING.has(type)) { shipping += amount; continue; }
    if (FEES.has(type)) { otherLines.push({ type, name: String(l.item_name || type), amountInclVatOre: amount }); continue; }
    total += amount; // varer og rabattlinjer
    if (type === "item" || type === "product") {
      const qty = Math.max(0, Math.round(Number(l.quantity) || 0));
      const sku = String(l.item_sku || "").trim();
      const name = String(l.item_name || "").trim();
      const same = lines.find((x) => sku && x.sku.toUpperCase() === sku.toUpperCase());
      if (same) same.quantity += qty;
      else if (qty > 0) lines.push({ sku, name, quantity: qty });
    } else if (amount !== 0) otherLines.push({ type, name: String(l.item_name || type), amountInclVatOre: amount });
  }
  const orderedAt = o.ordered_at || o.created_at || new Date().toISOString();
  return {
    shipmondoId: o.id,
    orderNumber: withHash(String(o.order_id || o.id)),
    orderDate: osloDate(orderedAt),
    status: String(o.order_status || ""),
    currency: currency || "NOK",
    totalInclVatOre: Math.max(0, total),
    shippingInclVatOre: shipping,
    lines,
    otherLines,
  };
}

async function smFetch(cfg: ShipmondoConfig, path: string) {
  const res = await fetch(BASE() + path, {
    headers: { Authorization: "Basic " + Buffer.from(`${cfg.user}:${cfg.key}`).toString("base64"), Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) throw new Error("Shipmondo avviste API-brukeren eller API-nøkkelen.");
  if (!res.ok) throw new Error(`Shipmondo svarte ${res.status}.`);
  return { body: await res.json(), totalPages: Number(res.headers.get("x-total-pages") || 1) };
}

export async function testShipmondo(cfg: ShipmondoConfig): Promise<string> {
  const { body } = await smFetch(cfg, "/account");
  const name = body?.company_name || body?.name || body?.email || "";
  return name ? `Tilkoblet Shipmondo-kontoen «${name}».` : "Tilkoblet Shipmondo.";
}

function setState(ok: boolean, error = "") {
  const now = Date.now();
  getRawDb().raw.prepare("UPDATE shipmondo_state SET last_poll_at=?, last_ok_at=CASE WHEN ? THEN ? ELSE last_ok_at END, last_error=? WHERE id=1").run(now, ok ? 1 : 0, now, error.slice(0, 500));
}

export function shipmondoState() {
  return getRawDb().raw.prepare("SELECT last_poll_at,last_ok_at,last_error FROM shipmondo_state WHERE id=1").get() as { last_poll_at: number | null; last_ok_at: number | null; last_error: string };
}

let running: Promise<{ imported: number }> | null = null;
export function pollShipmondo(): Promise<{ imported: number }> {
  if (running) return running;
  running = doPoll().finally(() => { running = null; });
  return running;
}

async function doPoll() {
  const cfg = shipmondoConfig();
  if (!cfg || !cfg.enabled) return { imported: 0 };
  const db = getRawDb().raw;
  const startIso = osloDayStartIso(cfg.startDate);
  const cursor = getSetting("shipmondo.cursor");
  // Litt overlapp mot forrige henting, så ingen ordre faller mellom to sjekker.
  const fromIso = cursor && cursor > startIso ? new Date(Math.max(Date.parse(startIso), Date.parse(cursor) - 2 * 3600_000)).toISOString() : startIso;
  let imported = 0;
  let newest = cursor || "";
  try {
    for (let page = 1, pages = 1; page <= pages && page <= 40; page++) {
      const { body, totalPages } = await smFetch(cfg, `/sales_orders?created_at_min=${encodeURIComponent(fromIso)}&per_page=25&page=${page}`);
      pages = totalPages;
      const list: SmOrder[] = Array.isArray(body) ? body : [];
      if (!list.length) break;
      for (const o of list) {
        if (o.created_at && o.created_at > newest) newest = o.created_at;
        if (!o.id || String(o.order_status) === "cancelled") continue;
        const orderedAt = o.ordered_at || o.created_at || "";
        if (orderedAt && Date.parse(orderedAt) < Date.parse(startIso)) continue;
        const messageId = `shipmondo:${o.id}`;
        if (db.prepare("SELECT 1 FROM inbox_messages WHERE message_id=?").get(messageId)) continue;
        const draft = toDraft(o);
        const now = Date.now();
        db.prepare(
          "INSERT INTO inbox_messages(id,message_id,from_address,from_name,subject,received_at,verified,status,source,payload,created_at,updated_at) VALUES(?,?,?,?,?,?,1,'new','shipmondo',?,?,?)",
        ).run(randomUUID(), messageId, "shipmondo", "Shipmondo", `Ordre ${draft.orderNumber}`, Date.parse(orderedAt) || now, JSON.stringify(draft), now, now);
        imported++;
      }
    }
    if (newest) setSetting("shipmondo.cursor", newest);
    setState(true);
  } catch (e) {
    setState(false, e instanceof Error ? e.message : String(e));
    throw e;
  }
  return { imported };
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startShipmondoPolling() {
  if (timer) return;
  const seconds = Math.max(120, Number(process.env.WOVV_SHIPMONDO_POLL_SECONDS || 300));
  const tick = () => { if (shipmondoConfig()?.enabled) void pollShipmondo().catch((e) => console.error("Shipmondo: henting feilet", e instanceof Error ? e.message : e)); };
  setTimeout(tick, 20_000);
  timer = setInterval(tick, seconds * 1000);
  timer.unref?.();
}
