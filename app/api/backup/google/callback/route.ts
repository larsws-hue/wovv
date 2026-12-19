import { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ensureFolder, exchangeCode } from "../../../../../lib/google-drive";
import { adminFrom, publicOrigin } from "../../../../../lib/admin-guard";
import { goTo } from "../../../../../lib/auth-http";

export async function GET(req: NextRequest) {
  const back = (k: "ok" | "feil", m: string) => { const r = goTo(`/innstillinger?${k}=${encodeURIComponent(m)}#sikkerhetskopi`); r.cookies.delete({ name: "wovv_oauth_state", path: "/api/backup/google" }); return r; };
  if (!adminFrom(req)) return back("feil", "Logg inn som administrator først.");
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return back("feil", "Google-tilkoblingen ble avbrutt.");
  const state = p.get("state") || "", expected = req.cookies.get("wovv_oauth_state")?.value || "";
  if (!state || state.length !== expected.length || !timingSafeEqual(Buffer.from(state), Buffer.from(expected))) return back("feil", "Ugyldig svar fra Google. Prøv igjen.");
  try {
    const token = await exchangeCode(p.get("code") || "", publicOrigin(req));
    await ensureFolder(token);
    return back("ok", "Google Drive er koblet til. Sikkerhetskopiene havner i mappen «Wovv sikkerhetskopi».");
  } catch (e) {
    return back("feil", e instanceof Error ? e.message : "Kunne ikke koble til Google Drive.");
  }
}
