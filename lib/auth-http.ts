import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS } from "./auth-store";

/** Avviser skjemaer sendt fra andre nettsteder. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function isHttps(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return req.nextUrl.protocol === "https:";
}

/** Relativ omdirigering, så den fungerer bak Hostingers proxy. */
export function goTo(path: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });
}

export function withSession(res: NextResponse, req: NextRequest, token: string) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isHttps(req),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return res;
}

export function clearSession(res: NextResponse, req: NextRequest) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: isHttps(req), sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}

export function clientKey(req: NextRequest, username: string): string {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "ukjent";
  return `${ip}|${username}`;
}

export const field = (f: FormData, k: string) => String(f.get(k) ?? "");
