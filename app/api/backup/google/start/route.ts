import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { DRIVE_SCOPE, googleClient, redirectUri } from "../../../../../lib/google-drive";
import { adminFrom, publicOrigin } from "../../../../../lib/admin-guard";
import { goTo } from "../../../../../lib/auth-http";

export async function GET(req: NextRequest) {
  if (!adminFrom(req)) return goTo("/innstillinger");
  const c = googleClient();
  if (!c) return goTo("/innstillinger?feil=" + encodeURIComponent("Lagre Client ID og Client secret først."));
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: c.id, redirect_uri: redirectUri(publicOrigin(req)), response_type: "code", scope: DRIVE_SCOPE, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state }).toString();
  const res = NextResponse.redirect(url.toString(), 303);
  res.cookies.set("wovv_oauth_state", state, { httpOnly: true, secure: publicOrigin(req).startsWith("https"), sameSite: "lax", path: "/api/backup/google", maxAge: 600 });
  return res;
}
