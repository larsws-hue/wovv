import "server-only";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, userForToken } from "./auth-store";

export function adminFrom(req: NextRequest) {
  const me = userForToken(req.cookies.get(SESSION_COOKIE)?.value);
  return me && me.is_admin && me.totp_enabled ? me : null;
}
export function publicOrigin(req: NextRequest) {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  const proto = (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "")).split(",")[0].trim();
  return `${proto}://${host}`;
}
