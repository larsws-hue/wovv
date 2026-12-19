// Kryptering av sikkerhetskopier: gzip + AES-256-GCM med nøkkel avledet fra passord (scrypt).
// Format: "WOVVBAK1" | salt(16) | iv(12) | tag(16) | kryptert innhold
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

const MAGIC = Buffer.from("WOVVBAK1");
const KDF = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function encryptBackup(plain: Buffer, password: string): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(password, salt, 32, KDF);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(gzipSync(plain, { level: 6 })), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export function decryptBackup(file: Buffer, password: string): Buffer {
  if (file.length < 52 || !file.subarray(0, 8).equals(MAGIC)) throw new Error("Filen er ikke en kryptert Wovv-sikkerhetskopi.");
  const salt = file.subarray(8, 24), iv = file.subarray(24, 36), tag = file.subarray(36, 52);
  const key = scryptSync(password, salt, 32, KDF);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  try {
    return gunzipSync(Buffer.concat([decipher.update(file.subarray(52)), decipher.final()]));
  } catch {
    throw new Error("Feil passord, eller filen er skadet.");
  }
}
