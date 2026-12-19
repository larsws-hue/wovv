// Google Drive via OAuth (drive.file: appen ser bare filer den selv har laget).
import "server-only";
import { getSetting, setSetting } from "./settings";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const FOLDER_NAME = "Wovv sikkerhetskopi";

export function googleClient() {
  const id = getSetting("google.clientId"), secret = getSetting("google.clientSecret");
  return id && secret ? { id, secret } : null;
}
export const redirectUri = (origin: string) => `${origin}/api/backup/google/callback`;

export async function exchangeCode(code: string, origin: string) {
  const c = googleClient();
  if (!c) throw new Error("Google-klienten er ikke satt opp.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: c.id, client_secret: c.secret, redirect_uri: redirectUri(origin), grant_type: "authorization_code" }),
  });
  const body = await res.json();
  if (!res.ok || !body.refresh_token) throw new Error(body.error_description || body.error || "Google ga ingen tilgang.");
  setSetting("google.refreshToken", body.refresh_token);
  return body.access_token as string;
}

async function accessToken(): Promise<string> {
  const c = googleClient(), refresh = getSetting("google.refreshToken");
  if (!c || !refresh) throw new Error("Google Drive er ikke koblet til.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: refresh, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json();
  if (!res.ok) {
    if (body.error === "invalid_grant") throw new Error("Tilgangen til Google Drive er trukket tilbake eller utløpt. Koble til på nytt under Innstillinger.");
    throw new Error(body.error_description || "Kunne ikke hente tilgang fra Google.");
  }
  return body.access_token;
}

async function api(path: string, init: RequestInit = {}, token?: string) {
  const t = token || (await accessToken());
  const res = await fetch(`https://www.googleapis.com${path}`, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init.headers || {}) }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Google Drive svarte ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

export async function ensureFolder(token?: string): Promise<string> {
  const existing = getSetting("google.folderId");
  if (existing) {
    try {
      const r = await (await api(`/drive/v3/files/${existing}?fields=id,trashed`, {}, token)).json();
      if (r.id && !r.trashed) return existing;
    } catch {}
  }
  const r = await (await api("/drive/v3/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }) }, token)).json();
  setSetting("google.folderId", r.id);
  return r.id;
}

export async function uploadFile(name: string, data: Buffer): Promise<{ id: string; size: number }> {
  const token = await accessToken();
  const folder = await ensureFolder(token);
  const init = await api("/upload/drive/v3/files?uploadType=resumable&fields=id,size", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/octet-stream", "X-Upload-Content-Length": String(data.length) },
    body: JSON.stringify({ name, parents: [folder] }),
  }, token);
  const location = init.headers.get("location");
  if (!location) throw new Error("Google Drive ga ingen opplastingsadresse.");
  const put = await fetch(location, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "Content-Length": String(data.length) }, body: new Uint8Array(data), signal: AbortSignal.timeout(600_000) });
  if (!put.ok) throw new Error(`Opplasting til Google Drive feilet (${put.status}).`);
  const r = await put.json();
  return { id: r.id, size: Number(r.size || data.length) };
}

export type DriveFile = { id: string; name: string; createdTime: string; size?: string };
export async function listBackups(): Promise<DriveFile[]> {
  const token = await accessToken();
  const folder = await ensureFolder(token);
  const q = encodeURIComponent(`'${folder}' in parents and trashed=false`);
  const r = await (await api(`/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=200&fields=files(id,name,createdTime,size)`, {}, token)).json();
  return r.files || [];
}

export async function deleteFile(id: string) {
  await api(`/drive/v3/files/${id}`, { method: "DELETE" });
}

export function driveConnected() {
  return !!googleClient() && !!getSetting("google.refreshToken");
}
export function disconnectDrive() {
  setSetting("google.refreshToken", null);
  setSetting("google.folderId", null);
}
