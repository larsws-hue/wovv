import { NextRequest } from "next/server";
import { SESSION_COOKIE, userForToken } from "../../../../lib/auth-store";
import { field, goTo, sameOrigin } from "../../../../lib/auth-http";
import { setSetting } from "../../../../lib/settings";
import { pollShipmondo, shipmondoConfig, testShipmondo } from "../../../../lib/shipmondo";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/innstillinger");
  const me = userForToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!me) return goTo("/login?return_to=%2Finnstillinger");
  if (!me.is_admin || !me.totp_enabled) return goTo("/innstillinger");
  const f = await req.formData();
  const back = (k: "ok" | "feil", m: string) => goTo(`/innstillinger?${k}=${encodeURIComponent(m)}`);
  const action = field(f, "action");
  if (action === "remove") {
    for (const k of ["shipmondo.user", "shipmondo.key", "shipmondo.cursor"]) setSetting(k, null);
    return back("ok", "Shipmondo-koblingen er fjernet.");
  }
  if (action === "save") {
    const current = shipmondoConfig();
    const user = field(f, "user").trim() || current?.user || "";
    const key = field(f, "key").trim() || current?.key || "";
    const startDate = field(f, "start_date") || current?.startDate || "2026-12-18";
    if (!user || !key) return back("feil", "Fyll inn API-bruker og API-nøkkel.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return back("feil", "Ugyldig startdato.");
    const cfg = { user, key, startDate, enabled: f.get("enabled") === "on" };
    let msg: string;
    try { msg = await testShipmondo(cfg); } catch (e) { return back("feil", `Ikke lagret: ${e instanceof Error ? e.message : "Kunne ikke koble til Shipmondo."}`); }
    setSetting("shipmondo.user", user);
    setSetting("shipmondo.key", key);
    if (current?.startDate !== startDate) setSetting("shipmondo.cursor", null);
    setSetting("shipmondo.startDate", startDate);
    setSetting("shipmondo.enabled", cfg.enabled ? "1" : "0");
    let extra = "";
    if (cfg.enabled) {
      try { const r = await pollShipmondo(); extra = r.imported ? ` ${r.imported} ordre ble lagt i innboksen.` : " Ingen nye ordre akkurat nå."; }
      catch (e) { extra = ` Henting feilet: ${e instanceof Error ? e.message : ""}`; }
    }
    return back("ok", `Lagret. ${msg}${extra}`);
  }
  return back("feil", "Ukjent handling.");
}
