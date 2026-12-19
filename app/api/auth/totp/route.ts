import { NextRequest } from "next/server";
import { SESSION_COOKIE, authenticate, disableTotp, enableTotp, revokeSessions, startTotpSetup, userForToken, verifySecondFactor } from "../../../../lib/auth-store";
import { field, goTo, sameOrigin } from "../../../../lib/auth-http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/konto/totrinn");
  const me = userForToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!me) return goTo("/login");
  const f = await req.formData();
  const fail = (m: string) => goTo(`/konto/totrinn?feil=${encodeURIComponent(m)}`);
  const action = field(f, "action");
  if (action === "start") {
    if (me.totp_enabled) return fail("Totrinnsinnlogging er allerede på.");
    startTotpSetup(me.id);
    return goTo("/konto/totrinn?oppsett=1");
  }
  if (action === "enable") {
    if (!enableTotp(me.id, field(f, "code"))) return goTo("/konto/totrinn?oppsett=1&feil=" + encodeURIComponent("Koden stemmer ikke. Sjekk at klokken på telefonen er riktig, og prøv med en ny kode."));
    revokeSessions(me.id, me.tokenHash);
    return goTo("/konto/totrinn?aktivert=1");
  }
  if (action === "disable") {
    if (me.is_admin) return fail("Administratorer må ha totrinnsinnlogging.");
    if (!authenticate(me.username, field(f, "password")) || !verifySecondFactor(me.id, field(f, "code"))) return fail("Passord eller kode stemmer ikke.");
    disableTotp(me.id);
    return goTo("/konto/totrinn?av=1");
  }
  if (action === "renew") {
    if (!verifySecondFactor(me.id, field(f, "code"))) return fail("Koden stemmer ikke.");
    disableTotp(me.id);
    startTotpSetup(me.id);
    return goTo("/konto/totrinn?oppsett=1");
  }
  return fail("Ukjent handling.");
}
