#!/usr/bin/env node
// Dekrypterer en Wovv-sikkerhetskopi uten portalen.
// Bruk: node scripts/dekrypter-sikkerhetskopi.mjs wovv-2026-12-19.wovvbak
// Lager wovv-2026-12-19.json (for «Sikkerhetskopi → gjenopprett» i portalen) og wovv-2026-12-19.sqlite (hele databasen).
import { createDecipheriv, scryptSync } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const file = process.argv[2];
if (!file) { console.error("Bruk: node dekrypter-sikkerhetskopi.mjs <fil.wovvbak>"); process.exit(1); }
const buf = readFileSync(file);
if (buf.subarray(0, 8).toString() !== "WOVVBAK1") { console.error("Ikke en Wovv-sikkerhetskopi."); process.exit(1); }
const rl = createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question("Passord for sikkerhetskopien: ");
rl.close();
const key = scryptSync(password, buf.subarray(8, 24), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const d = createDecipheriv("aes-256-gcm", key, buf.subarray(24, 36));
d.setAuthTag(buf.subarray(36, 52));
let content;
try { content = JSON.parse(gunzipSync(Buffer.concat([d.update(buf.subarray(52)), d.final()])).toString("utf8")); }
catch { console.error("Feil passord, eller filen er skadet."); process.exit(1); }
const base = file.replace(/\.wovvbak$/, "");
writeFileSync(base + ".json", JSON.stringify(content.bundle));
if (content.sqlite) writeFileSync(base + ".sqlite", Buffer.from(content.sqlite, "base64"));
console.log(`Ferdig: ${base}.json${content.sqlite ? ` og ${base}.sqlite` : ""}`);
