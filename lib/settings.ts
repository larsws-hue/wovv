import "server-only";
import { getRawDb } from "../db";

export function getSetting(key: string): string | null {
  const r = getRawDb().raw.prepare("SELECT value FROM app_settings WHERE key=?").get(key) as { value: string } | undefined;
  return r ? r.value : null;
}

export function setSetting(key: string, value: string | null) {
  const db = getRawDb().raw;
  if (value === null) db.prepare("DELETE FROM app_settings WHERE key=?").run(key);
  else db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at").run(key, value, Date.now());
}
