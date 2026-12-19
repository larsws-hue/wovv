// Egen innlogging. Filnavn og funksjonsnavn er beholdt fra ChatGPT-versjonen,
// slik at resten av appen ikke trenger endringer.
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, userForToken } from "../lib/auth-store";

export type ChatGPTUser = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
  isAdmin: boolean;
  totpEnabled: boolean;
};

export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const u = userForToken(token);
  if (!u) return null;
  return {
    userId: u.id,
    displayName: u.display_name,
    email: u.username,
    fullName: u.display_name,
    isAdmin: !!u.is_admin,
    totpEnabled: !!u.totp_enabled,
  };
}

export async function requireChatGPTUser(returnTo: string): Promise<ChatGPTUser> {
  const user = await getChatGPTUser();
  if (!user) redirect(chatGPTSignInPath(returnTo));
  // Administratorer må ha totrinnsinnlogging før de kan bruke portalen.
  if (user.isAdmin && !user.totpEnabled && !returnTo.startsWith("/konto/totrinn")) redirect("/konto/totrinn?krav=1");
  return user;
}

export function safeRelativeReturnPath(value: string | null | undefined): string {
  const v = String(value || "/");
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return "/";
  try {
    const url = new URL(v, "https://app.local");
    if (url.origin !== "https://app.local") return "/";
    if (url.pathname.startsWith("/login") || url.pathname.startsWith("/api/") || url.pathname.startsWith("/konto/totrinn")) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}

export function chatGPTSignInPath(returnTo: string): string {
  return `/login?return_to=${encodeURIComponent(safeRelativeReturnPath(returnTo))}`;
}

export function chatGPTSignOutPath(): string {
  return "/api/auth/logout";
}
