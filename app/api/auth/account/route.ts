import { NextRequest } from "next/server";
import { SESSION_COOKIE, authenticate, revokeSessions, setPassword, userForToken } from "../../../../lib/auth-store";
import { field, goTo, sameOrigin } from "../../../../lib/auth-http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/konto");
  const me = userForToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!me) return goTo("/login?return_to=%2Fkonto");
  const f = await req.formData();
  const fail = (m: string) => goTo(`/konto?feil=${encodeURIComponent(m)}`);
  if (!authenticate(me.username, field(f, "current"))) return fail("Nåværende passord er feil.");
  if (field(f, "password") !== field(f, "password2")) return fail("De nye passordene er ikke like.");
  try {
    setPassword(me.id, field(f, "password"));
    revokeSessions(me.id, me.tokenHash);
    return goTo("/konto?ok=1");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Kunne ikke endre passordet.");
  }
}
