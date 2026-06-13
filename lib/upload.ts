// Shared upload validation rules for in-call file sharing.

export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_RECORDING_BYTES = 500 * 1024 * 1024; // 500 MB

export const ALLOWED_FILE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
]);

const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "application/pdf": ".pdf",
  "text/plain": ".txt",
  "text/csv": ".csv",
  "application/zip": ".zip",
};

const RESERVED_CHARS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);

/**
 * A safe display name for an uploaded file: drops control characters and
 * filesystem-reserved characters while keeping letters, digits, dots, dashes
 * and spaces. The on-disk name is always random, so this is purely cosmetic
 * defense-in-depth.
 */
export function sanitizeFilename(name: string): string {
  const base = Array.from(name)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) return false; // control chars
      return !RESERVED_CHARS.has(ch);
    })
    .join("")
    .trim();
  return (base || "file").slice(0, 120);
}

export function extForMime(mime: string, fallbackName: string): string {
  if (EXT_BY_MIME[mime]) return EXT_BY_MIME[mime];
  const m = /\.[a-z0-9]{1,8}$/i.exec(fallbackName);
  return m ? m[0].toLowerCase() : "";
}
