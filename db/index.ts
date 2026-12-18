// Lagring for egen drift (Hostinger Node.js).
// Erstatter Cloudflare D1 (SQLite) med en lokal SQLite-fil via node:sqlite,
// og Cloudflare R2 med vanlige filer på disk. API-et etterligner de delene av
// D1/R2 som appen bruker, slik at resten av koden kan stå uendret.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "./schema";

type Value = null | number | bigint | string | Uint8Array;

export function dataDir(): string {
  const dir =
    process.env.WOVV_DATA_DIR ||
    (process.env.HOME ? path.join(process.env.HOME, "wovv-data") : path.join(process.cwd(), "data"));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function toValue(v: unknown): Value {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number" || typeof v === "bigint" || typeof v === "string") return v;
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return String(v);
}

export type D1Result<T = Record<string, unknown>> = {
  results: T[];
  success: true;
  meta: { changes: number; last_row_id: number; duration: number };
};

export class PreparedStatement {
  constructor(
    private db: LocalD1,
    readonly sql: string,
    readonly params: Value[] = [],
  ) {}
  bind(...values: unknown[]): PreparedStatement {
    return new PreparedStatement(this.db, this.sql, values.map(toValue));
  }
  private stmt(): StatementSync {
    return this.db.raw.prepare(this.sql);
  }
  /** Synkron kjøring, brukt av batch() inne i en transaksjon. */
  execSync<T = Record<string, unknown>>(): D1Result<T> {
    const st = this.stmt();
    if (st.columns().length > 0) {
      const rows = st.all(...this.params) as T[];
      return { results: rows, success: true, meta: { changes: 0, last_row_id: 0, duration: 0 } };
    }
    const r = st.run(...this.params);
    return {
      results: [],
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid), duration: 0 },
    };
  }
  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const row = this.stmt().get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.execSync<T>();
  }
  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.execSync<T>();
  }
  async raw<T = unknown[]>(): Promise<T[]> {
    const st = this.stmt();
    st.setReturnArrays?.(true);
    return st.all(...this.params) as T[];
  }
}

export class LocalD1 {
  constructor(readonly raw: DatabaseSync) {}
  prepare(sql: string): PreparedStatement {
    return new PreparedStatement(this, sql);
  }
  /** Som D1: alle setninger kjøres i én transaksjon, alt eller ingenting. */
  async batch<T = Record<string, unknown>>(statements: PreparedStatement[]): Promise<D1Result<T>[]> {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const out = statements.map((s) => s.execSync<T>());
      this.raw.exec("COMMIT");
      return out;
    } catch (e) {
      try {
        this.raw.exec("ROLLBACK");
      } catch {}
      throw e;
    }
  }
  async exec(sql: string) {
    this.raw.exec(sql);
    return { count: 0, duration: 0 };
  }
}

const globalKey = Symbol.for("wovv.localD1");
type G = typeof globalThis & { [globalKey]?: LocalD1 };

function migrate(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS __wovv_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const dir = path.join(process.cwd(), "drizzle");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set(
    (db.prepare("SELECT name FROM __wovv_migrations").all() as { name: string }[]).map((r) => r.name),
  );
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO __wovv_migrations(name,applied_at) VALUES(?,?)").run(f, Date.now());
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

export function getRawDb(): LocalD1 {
  const g = globalThis as G;
  if (g[globalKey]) return g[globalKey]!;
  const file = path.join(dataDir(), "wovv.sqlite");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  migrate(db);
  g[globalKey] = new LocalD1(db);
  return g[globalKey]!;
}

export function getDb() {
  return drizzle(
    async (sql, params, method) => {
      const st = getRawDb().raw.prepare(sql);
      const args = (params as unknown[]).map(toValue);
      if (method === "run") {
        st.run(...args);
        return { rows: [] };
      }
      st.setReturnArrays?.(true);
      if (method === "get") {
        const row = st.get(...args) as unknown[] | undefined;
        return { rows: (row ?? undefined) as unknown as unknown[] };
      }
      return { rows: st.all(...args) as unknown as unknown[][] };
    },
    { schema },
  );
}

// ---------- Dokumentlager (erstatter R2) ----------

type PutValue = string | ArrayBuffer | ArrayBufferView | Blob | ReadableStream;
export type StoredObject = {
  key: string;
  size: number;
  httpMetadata: { contentType?: string };
  body: ReadableStream<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
};

function safeKey(key: string): string {
  const parts = key.split("/").filter((p) => p && p !== "." && p !== "..");
  if (!parts.length) throw new Error("Ugyldig filnavn.");
  return path.join(dataDir(), "documents", ...parts);
}

async function toBuffer(value: PutValue): Promise<Buffer> {
  if (typeof value === "string") return Buffer.from(value, "utf8");
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (typeof Blob !== "undefined" && value instanceof Blob) return Buffer.from(await value.arrayBuffer());
  return Buffer.from(await new Response(value as ReadableStream).arrayBuffer());
}

export class LocalBucket {
  async put(key: string, value: PutValue, opts?: { httpMetadata?: { contentType?: string } }) {
    const file = safeKey(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const buf = await toBuffer(value);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, file);
    fs.writeFileSync(`${file}.meta.json`, JSON.stringify({ contentType: opts?.httpMetadata?.contentType ?? "" }));
    return { key, size: buf.length };
  }
  async get(key: string): Promise<StoredObject | null> {
    const file = safeKey(key);
    if (!fs.existsSync(file)) return null;
    const buf = fs.readFileSync(file);
    let contentType: string | undefined;
    try {
      contentType = JSON.parse(fs.readFileSync(`${file}.meta.json`, "utf8")).contentType || undefined;
    } catch {}
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    return {
      key,
      size: buf.length,
      httpMetadata: { contentType },
      get body() {
        return new Response(buf).body!;
      },
      arrayBuffer: async () => ab,
      text: async () => buf.toString("utf8"),
    };
  }
  async head(key: string) {
    const file = safeKey(key);
    return fs.existsSync(file) ? { key, size: fs.statSync(file).size } : null;
  }
  async delete(keys: string | string[]) {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      const file = safeKey(key);
      fs.rmSync(file, { force: true });
      fs.rmSync(`${file}.meta.json`, { force: true });
    }
  }
}

const bucket = new LocalBucket();
export function getDocumentsBucket(): LocalBucket {
  return bucket;
}
