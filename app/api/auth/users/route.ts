import { NextRequest } from "next/server";
import { SESSION_COOKIE, createUser, disableTotp, getUser, revokeSessions, setPassword, updateUser, userForToken } from "../../../../lib/auth-store";
import { field, goTo, sameOrigin } from "../../../../lib/auth-http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/brukere");
  const me = userForToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!me) return goTo("/login?return_to=%2Fbrukere");
  if (!me.is_admin || !me.totp_enabled) return goTo("/brukere");
  const f = await req.formData();
  const action = field(f, "action");
  const id = field(f, "id");
  const fail = (m: string) => goTo(`/brukere?feil=${encodeURIComponent(m)}`);
  try {
    if (action === "create") {
      if (field(f, "password") !== field(f, "password2")) return fail("Passordene er ikke like.");
      createUser({ username: field(f, "username"), displayName: field(f, "display_name"), password: field(f, "password"), isAdmin: f.get("is_admin") === "on" });
      return goTo("/brukere?ok=opprettet");
    }
    if (action === "password") {
      setPassword(id, field(f, "password"));
      if (id !== me.id) revokeSessions(id);
      return goTo("/brukere?ok=passord");
    }
    if (action === "reset2fa") {
      if (id === me.id) return fail("Du kan ikke nullstille din egen totrinnsinnlogging her. Bruk Min konto.");
      if (!getUser(id)) return fail("Brukeren finnes ikke.");
      disableTotp(id);
      revokeSessions(id);
      return goTo("/brukere?ok=totrinn");
    }
    if (action === "update") {
      updateUser(id, { displayName: field(f, "display_name"), isAdmin: f.get("is_admin") === "on", active: f.get("active") === "on" });
      return goTo("/brukere?ok=lagret");
    }
    return fail("Ukjent handling.");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Noe gikk galt.");
  }
}
