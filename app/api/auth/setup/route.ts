import { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { countUsers, createSession, createUser } from "../../../../lib/auth-store";
import { field, goTo, sameOrigin, withSession } from "../../../../lib/auth-http";

function codeMatches(given: string): boolean {
  const expected = process.env.WOVV_SETUP_CODE || "";
  if (!expected) return false;
  const a = Buffer.from(given.trim()), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/login");
  if (countUsers() > 0) return goTo("/login");
  const f = await req.formData();
  if (!codeMatches(field(f, "setup_code"))) return goTo("/login?feil=kode");
  if (field(f, "password") !== field(f, "password2")) return goTo("/login?feil=ulike");
  try {
    const user = createUser({ username: field(f, "username"), displayName: field(f, "display_name"), password: field(f, "password"), isAdmin: true });
    return withSession(goTo("/brukere?ok=opprettet"), req, createSession(user.id));
  } catch (e) {
    return goTo(`/login?melding=${encodeURIComponent(e instanceof Error ? e.message : "Kunne ikke opprette brukeren.")}`);
  }
}
