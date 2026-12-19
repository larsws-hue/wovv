import "server-only";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { getRawDb } from "../db";
import { newSecret, verifyTotp } from "./totp";

export const SESSION_COOKIE = "wovv_session";
export const SESSION_DAYS = 30;

export type AppUser = {
  id: string;
  username: string;
  display_name: string;
  is_admin: number;
  active: number;
  created_at: number;
  totp_enabled: number;
};

const raw = () => getRawDb().raw;

export function normalizeUsername(u: string): string {
  return String(u || "").trim().toLowerCase();
}

export function validateUsername(u: string): string | null {
  if (!/^[a-z0-9._@-]{3,60}$/.test(u)) return "Brukernavnet må være 3–60 tegn (bokstaver a–z, tall, punktum, @, - eller _).";
  return null;
}

export function validatePassword(p: string): string | null {
  if (typeof p !== "string" || p.length < 10) return "Passordet må ha minst 10 tegn.";
  if (p.length > 200) return "Passordet er for langt.";
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, saltB64, keyB64] = String(stored).split("$");
  if (alg !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Brukes når brukernavnet ikke finnes, så svartiden ikke avslører det.
const DUMMY_HASH = hashPassword(randomBytes(12).toString("hex"));

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function countUsers(): number {
  const r = raw().prepare("SELECT COUNT(*) AS n FROM app_users").get() as { n: number };
  return Number(r.n);
}

export function listUsers(): AppUser[] {
  return raw()
    .prepare("SELECT id,username,display_name,is_admin,active,created_at,totp_enabled FROM app_users ORDER BY active DESC, display_name COLLATE NOCASE")
    .all() as AppUser[];
}

export function getUser(id: string): AppUser | null {
  return (raw().prepare("SELECT id,username,display_name,is_admin,active,created_at,totp_enabled FROM app_users WHERE id=?").get(id) as AppUser) ?? null;
}

export function createUser(input: { username: string; displayName: string; password: string; isAdmin: boolean }): AppUser {
  const username = normalizeUsername(input.username);
  const err = validateUsername(username) || validatePassword(input.password);
  if (err) throw new Error(err);
  const displayName = String(input.displayName || "").trim().slice(0, 80) || username;
  if (raw().prepare("SELECT 1 FROM app_users WHERE username=?").get(username)) throw new Error("Brukernavnet er allerede i bruk.");
  const id = randomUUID();
  const now = Date.now();
  raw()
    .prepare("INSERT INTO app_users(id,username,display_name,password_hash,is_admin,active,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)")
    .run(id, username, displayName, hashPassword(input.password), input.isAdmin ? 1 : 0, now, now);
  return getUser(id)!;
}

export function setPassword(userId: string, password: string) {
  const err = validatePassword(password);
  if (err) throw new Error(err);
  raw().prepare("UPDATE app_users SET password_hash=?, updated_at=? WHERE id=?").run(hashPassword(password), Date.now(), userId);
}

export function revokeSessions(userId: string, exceptTokenHash?: string) {
  if (exceptTokenHash) raw().prepare("DELETE FROM app_sessions WHERE user_id=? AND token_hash<>?").run(userId, exceptTokenHash);
  else raw().prepare("DELETE FROM app_sessions WHERE user_id=?").run(userId);
}

function activeAdmins(): number {
  return Number((raw().prepare("SELECT COUNT(*) AS n FROM app_users WHERE is_admin=1 AND active=1").get() as { n: number }).n);
}

export function updateUser(id: string, changes: { displayName?: string; isAdmin?: boolean; active?: boolean }) {
  const u = getUser(id);
  if (!u) throw new Error("Brukeren finnes ikke.");
  const willBeAdmin = changes.isAdmin ?? !!u.is_admin;
  const willBeActive = changes.active ?? !!u.active;
  if (u.is_admin && u.active && (!willBeAdmin || !willBeActive) && activeAdmins() <= 1)
    throw new Error("Det må finnes minst én aktiv administrator.");
  raw()
    .prepare("UPDATE app_users SET display_name=?, is_admin=?, active=?, updated_at=? WHERE id=?")
    .run(String(changes.displayName ?? u.display_name).trim().slice(0, 80) || u.username, willBeAdmin ? 1 : 0, willBeActive ? 1 : 0, Date.now(), id);
  if (!willBeActive) revokeSessions(id);
}

export function authenticate(username: string, password: string): AppUser | null {
  const row = raw()
    .prepare("SELECT id,password_hash,active FROM app_users WHERE username=?")
    .get(normalizeUsername(username)) as { id: string; password_hash: string; active: number } | undefined;
  if (!row) {
    verifyPassword(password, DUMMY_HASH);
    return null;
  }
  if (!verifyPassword(password, row.password_hash) || !row.active) return null;
  return getUser(row.id);
}

export function createSession(userId: string): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  raw().prepare("DELETE FROM app_sessions WHERE expires_at<?").run(now);
  raw()
    .prepare("INSERT INTO app_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)")
    .run(hashToken(token), userId, now + SESSION_DAYS * 86400_000, now);
  return token;
}

export function userForToken(token: string | undefined): (AppUser & { tokenHash: string }) | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const row = raw()
    .prepare(
      "SELECT u.id,u.username,u.display_name,u.is_admin,u.active,u.created_at,u.totp_enabled FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1",
    )
    .get(tokenHash, Date.now()) as AppUser | undefined;
  return row ? { ...row, tokenHash } : null;
}

export function deleteSession(token: string | undefined) {
  if (token) raw().prepare("DELETE FROM app_sessions WHERE token_hash=?").run(hashToken(token));
}

// Enkel beskyttelse mot gjetting av passord.
const failures = new Map<string, { n: number; until: number }>();
export function loginBlocked(key: string): boolean {
  const f = failures.get(key);
  return !!f && f.n >= 8 && f.until > Date.now();
}
export function recordLoginFailure(key: string) {
  const now = Date.now();
  const f = failures.get(key);
  const n = f && f.until > now ? f.n + 1 : 1;
  failures.set(key, { n, until: now + 15 * 60_000 });
}
export function clearLoginFailures(key: string) {
  failures.delete(key);
}

// ---------- Totrinnsinnlogging ----------

export function startTotpSetup(userId: string): string {
  const secret = newSecret();
  raw().prepare("UPDATE app_users SET totp_pending=?, updated_at=? WHERE id=?").run(secret, Date.now(), userId);
  return secret;
}
export function pendingTotp(userId: string): string | null {
  const r = raw().prepare("SELECT totp_pending FROM app_users WHERE id=?").get(userId) as { totp_pending: string | null } | undefined;
  return r?.totp_pending ?? null;
}

function newRecoveryCodes(): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: 8 }, () => randomBytes(5).toString("hex").toUpperCase().replace(/(.{5})/, "$1-"));
  return { plain, hashes: plain.map((c) => hashToken(c.replace(/-/g, ""))) };
}

export function enableTotp(userId: string, code: string): boolean {
  const secret = pendingTotp(userId);
  if (!secret) return false;
  const step = verifyTotp(secret, code);
  if (step === null) return false;
  const rc = newRecoveryCodes();
  raw().prepare("UPDATE app_users SET totp_secret=?, totp_pending=NULL, totp_enabled=1, totp_last_step=?, recovery_codes=?, recovery_show=?, updated_at=? WHERE id=?")
    .run(secret, step, JSON.stringify(rc.hashes), JSON.stringify(rc.plain), Date.now(), userId);
  return true;
}

/** Engangsvisning av gjenopprettingskoder rett etter at totrinn er slått på. */
export function takeRecoveryCodesToShow(userId: string): string[] | null {
  const r = raw().prepare("SELECT recovery_show FROM app_users WHERE id=?").get(userId) as { recovery_show: string | null } | undefined;
  if (!r?.recovery_show) return null;
  raw().prepare("UPDATE app_users SET recovery_show=NULL WHERE id=?").run(userId);
  return JSON.parse(r.recovery_show);
}

export function disableTotp(userId: string) {
  raw().prepare("UPDATE app_users SET totp_secret=NULL, totp_pending=NULL, totp_enabled=0, totp_last_step=0, recovery_codes='[]', recovery_show=NULL, updated_at=? WHERE id=?").run(Date.now(), userId);
}

export function remainingRecoveryCodes(userId: string): number {
  const r = raw().prepare("SELECT recovery_codes FROM app_users WHERE id=?").get(userId) as { recovery_codes: string } | undefined;
  return r ? (JSON.parse(r.recovery_codes) as string[]).length : 0;
}

/** Sjekker kode fra appen (samme kode kan ikke brukes to ganger) eller en gjenopprettingskode. */
export function verifySecondFactor(userId: string, input: string): "totp" | "recovery" | null {
  const r = raw().prepare("SELECT totp_secret,totp_last_step,recovery_codes FROM app_users WHERE id=? AND totp_enabled=1").get(userId) as
    { totp_secret: string; totp_last_step: number; recovery_codes: string } | undefined;
  if (!r) return null;
  const step = verifyTotp(r.totp_secret, input);
  if (step !== null && step > Number(r.totp_last_step)) {
    raw().prepare("UPDATE app_users SET totp_last_step=? WHERE id=?").run(step, userId);
    return "totp";
  }
  const h = hashToken(input.replace(/[\s-]/g, "").toUpperCase());
  const codes = JSON.parse(r.recovery_codes) as string[];
  if (codes.includes(h)) {
    raw().prepare("UPDATE app_users SET recovery_codes=? WHERE id=?").run(JSON.stringify(codes.filter((c) => c !== h)), userId);
    return "recovery";
  }
  return null;
}

export function createChallenge(userId: string): string {
  const token = randomBytes(32).toString("base64url");
  raw().prepare("DELETE FROM app_login_challenges WHERE expires_at<?").run(Date.now());
  raw().prepare("INSERT INTO app_login_challenges(token_hash,user_id,expires_at,attempts) VALUES(?,?,?,0)").run(hashToken(token), userId, Date.now() + 5 * 60_000);
  return token;
}
export function challengeUser(token: string | undefined): { userId: string; attempts: number } | null {
  if (!token) return null;
  const r = raw().prepare("SELECT user_id,attempts FROM app_login_challenges WHERE token_hash=? AND expires_at>?").get(hashToken(token), Date.now()) as { user_id: string; attempts: number } | undefined;
  return r ? { userId: r.user_id, attempts: Number(r.attempts) } : null;
}
export function bumpChallenge(token: string) {
  raw().prepare("UPDATE app_login_challenges SET attempts=attempts+1 WHERE token_hash=?").run(hashToken(token));
}
export function dropChallenge(token: string | undefined) {
  if (token) raw().prepare("DELETE FROM app_login_challenges WHERE token_hash=?").run(hashToken(token));
}
