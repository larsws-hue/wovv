import { NextRequest } from "next/server";
import { SESSION_COOKIE, deleteSession } from "../../../../lib/auth-store";
import { clearSession, goTo, sameOrigin } from "../../../../lib/auth-http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return goTo("/");
  deleteSession(req.cookies.get(SESSION_COOKIE)?.value);
  return clearSession(goTo("/login?utlogget=1"), req);
}
