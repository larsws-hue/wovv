import { NextRequest } from "next/server";
import { bumpChallenge, challengeUser, createSession, dropChallenge, verifySecondFactor } from "../../../../lib/auth-store";
import { field, goTo, sameOrigin, withSession } from "../../../../lib/auth-http";
import { safeRelativeReturnPath } from "../../../chatgpt-auth";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/login");
  const token = req.cookies.get("wovv_2fa")?.value;
  const f = await req.formData();
  const returnTo = safeRelativeReturnPath(field(f, "return_to"));
  const ch = challengeUser(token);
  if (!ch || ch.attempts >= 5) {
    dropChallenge(token);
    const r = goTo(`/login?return_to=${encodeURIComponent(returnTo)}&feil=utlopt`);
    r.cookies.delete("wovv_2fa");
    return r;
  }
  const kind = verifySecondFactor(ch.userId, field(f, "code"));
  if (!kind) {
    bumpChallenge(token!);
    return goTo(`/login/kode?return_to=${encodeURIComponent(returnTo)}&feil=1`);
  }
  dropChallenge(token);
  const res = withSession(goTo(kind === "recovery" ? "/konto/totrinn?brukt=1" : returnTo), req, createSession(ch.userId));
  res.cookies.delete("wovv_2fa");
  return res;
}
