import fs from "node:fs";
import path from "node:path";
import { fsIsWritable } from "./store";

// Stores uploaded attachments and recordings on disk when the filesystem is
// writable, falling back to an in-memory map (anchored on globalThis) on
// read-only hosts so the demo still works end-to-end.

const g = globalThis as unknown as { __atomBlobs?: Map<string, Buffer> };
function mem(): Map<string, Buffer> {
  if (!g.__atomBlobs) g.__atomBlobs = new Map();
  return g.__atomBlobs;
}

export function putBlob(dir: string, name: string, data: Buffer): void {
  if (fsIsWritable()) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), data);
  } else {
    mem().set(`${dir}/${name}`, data);
  }
}

export function getBlob(dir: string, name: string): Buffer | null {
  if (fsIsWritable()) {
    const p = path.join(dir, name);
    return fs.existsSync(p) ? fs.readFileSync(p) : null;
  }
  return mem().get(`${dir}/${name}`) ?? null;
}
