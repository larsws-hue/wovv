import { NextRequest } from "next/server";
import { authenticate, clearLoginFailures, createChallenge, createSession, loginBlocked, normalizeUsername, recordLoginFailure } from "../../../../lib/auth-store";
import { clientKey, field, goTo, sameOrigin, withSession } from "../../../../lib/auth-http";
import { safeRelativeReturnPath } from "../../../chatgpt-auth";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/login?feil=ugyldig");
  const f = await req.formData();
  const username = normalizeUsername(field(f, "username"));
  const returnTo = safeRelativeReturnPath(field(f, "return_to"));
  const back = `/login?return_to=${encodeURIComponent(returnTo)}`;
  const key = clientKey(req, username);
  if (loginBlocked(key)) return goTo(`${back}&feil=sperret`);
  const user = authenticate(username, field(f, "password"));
  if (!user) {
    recordLoginFailure(key);
    return goTo(`${back}&feil=feil`);
  }
  clearLoginFailures(key);
  if (user.totp_enabled) {
    const res = goTo(`/login/kode?return_to=${encodeURIComponent(returnTo)}`);
    res.cookies.set("wovv_2fa", createChallenge(user.id), { httpOnly: true, secure: req.headers.get("x-forwarded-proto")?.startsWith("https") ?? req.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: 300 });
    return res;
  }
  return withSession(goTo(returnTo), req, createSession(user.id));
}
