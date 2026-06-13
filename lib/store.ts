import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildSeed } from "./seed";
import type { DB } from "./types";

// Hybrid persistence: writes to data/db.json when the filesystem is writable
// (durable across restarts in a normal Node host / container with a volume),
// and falls back to a pure in-memory store on read-only filesystems.
//
// The store is anchored on `globalThis` so the custom server process and the
// Next.js route-handler module graph — which are bundled separately — share a
// single instance within the one Node process.

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const RECORDING_DIR = path.join(DATA_DIR, "recordings");

interface StoreState {
  db: DB;
}

const g = globalThis as unknown as { __atomStore?: StoreState };

let fsWritable: boolean | null = null;
function canWriteFS(): boolean {
  // Tests opt into a pure in-memory store so they never touch data/db.json.
  if (process.env.ATOM_MEMORY_ONLY === "1") return false;
  if (fsWritable !== null) return fsWritable;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const probe = path.join(DATA_DIR, `.wt-${process.pid}`);
    fs.writeFileSync(probe, "ok");
    fs.unlinkSync(probe);
    fsWritable = true;
  } catch {
    fsWritable = false;
  }
  return fsWritable;
}

export function fsIsWritable(): boolean {
  return canWriteFS();
}

function ensureDirs(): void {
  if (!canWriteFS()) return;
  for (const dir of [UPLOAD_DIR, RECORDING_DIR]) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      /* ignore */
    }
  }
}

function loadFromDisk(): DB | null {
  if (!canWriteFS()) return null;
  try {
    if (fs.existsSync(DB_FILE)) {
      return JSON.parse(fs.readFileSync(DB_FILE, "utf8")) as DB;
    }
  } catch {
    /* corrupt file — fall back to seed */
  }
  return null;
}

function state(): StoreState {
  if (!g.__atomStore) {
    ensureDirs();
    g.__atomStore = { db: loadFromDisk() ?? buildSeed() };
  }
  return g.__atomStore;
}

export function getDB(): DB {
  return state().db;
}

export function saveDB(): void {
  if (!canWriteFS()) return;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(state().db, null, 2));
  } catch {
    /* ignore on read-only FS */
  }
}

/** Mutate the DB in place and persist. Returns the mutator's result. */
export function update<T>(mutator: (db: DB) => T): T {
  const result = mutator(getDB());
  saveDB();
  return result;
}

export function resetDB(): void {
  g.__atomStore = { db: buildSeed() };
  saveDB();
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

/** Cryptographically strong, URL-safe token for invites / rejoin secrets. */
export function randomToken(bytes = 18): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function nowISO(): string {
  return new Date().toISOString();
}
