// Patches a WebM blob produced by MediaRecorder so it has a proper Duration
// field inside the Segment > Info element. MediaRecorder writes WebM without
// a known duration which makes the file fail to seek / show 0:00 in many
// desktop players (QuickTime, Windows Media Player, VLC under some versions).
//
// Algorithm (based on the well-known fix-webm-duration approach):
//  1. Walk the top-level Segment.
//  2. Inside Segment, find the Info element.
//  3. Inside Info, either overwrite an existing Duration or insert one.
//  4. Resize parent length-fields (Info, Segment) accordingly.
//
// Pure browser code — runs on the Uint8Array we hand to fetch() before upload.

type Pos = { off: number; len: number };

const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_DURATION = 0x4489;

function readVIntLen(view: DataView, off: number): number {
  const b = view.getUint8(off);
  if (b === 0) return 0;
  let length = 1;
  let mask = 0x80;
  while (!(b & mask) && length < 8) {
    length++;
    mask >>= 1;
  }
  return length;
}

function readVIntValue(view: DataView, off: number, length: number): number {
  let value = view.getUint8(off) & ((1 << (8 - length)) - 1);
  for (let i = 1; i < length; i++) value = value * 256 + view.getUint8(off + i);
  return value;
}

function readId(view: DataView, off: number): { id: number; idLen: number } {
  const len = readVIntLen(view, off);
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + view.getUint8(off + i);
  return { id, idLen: len };
}

/** Encode a VINT for an unknown-size payload (length-field width = `width`). */
function encodeVInt(value: number, width: number): Uint8Array {
  const out = new Uint8Array(width);
  const flag = 1 << (8 - width);
  out[0] = flag | ((value >> ((width - 1) * 8)) & (flag - 1));
  for (let i = 1; i < width; i++) {
    out[i] = (value >> ((width - 1 - i) * 8)) & 0xff;
  }
  return out;
}

function buildDurationElement(durationMs: number): Uint8Array {
  // Duration: ID 0x4489, length=8, value=Float64 in milliseconds (TimecodeScale defaults to 1ms = 1_000_000ns).
  const buf = new ArrayBuffer(2 + 1 + 8);
  const view = new DataView(buf);
  view.setUint8(0, 0x44);
  view.setUint8(1, 0x89);
  view.setUint8(2, 0x88); // VINT length 1, value 8
  view.setFloat64(3, durationMs);
  return new Uint8Array(buf);
}

function findChild(view: DataView, parent: Pos, targetId: number): Pos | null {
  let off = parent.off;
  const end = parent.off + parent.len;
  while (off < end) {
    const { id, idLen } = readId(view, off);
    const sizeLen = readVIntLen(view, off + idLen);
    const size = readVIntValue(view, off + idLen, sizeLen);
    const dataOff = off + idLen + sizeLen;
    if (id === targetId) return { off: dataOff, len: size };
    off = dataOff + size;
  }
  return null;
}

export async function patchWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return blob;
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  // Locate the Segment.
  let off = 0;
  // Skip EBML header.
  while (off < bytes.length - 4) {
    const { id, idLen } = readId(view, off);
    const sizeLen = readVIntLen(view, off + idLen);
    const size = readVIntValue(view, off + idLen, sizeLen);
    if (id === ID_SEGMENT) {
      // Walk into segment.
      const segDataOff = off + idLen + sizeLen;
      // For unknown-size segments size === all-bits-set, treat remainder as the segment.
      const segDataEnd = segDataOff + (size > bytes.length ? bytes.length - segDataOff : size);
      const segment: Pos = { off: segDataOff, len: segDataEnd - segDataOff };
      const info = findChild(view, segment, ID_INFO);
      if (!info) return blob;
      const dur = findChild(view, info, ID_DURATION);
      if (dur && dur.len === 8) {
        // Overwrite existing Duration value in place.
        const out = new Uint8Array(buf.byteLength);
        out.set(bytes);
        new DataView(out.buffer).setFloat64(dur.off, durationMs);
        return new Blob([out], { type: blob.type });
      }
      // Otherwise, splice a new Duration element at the start of Info's
      // payload and rewrite Info / Segment length fields to cover it.
      const durEl = buildDurationElement(durationMs);
      const newInfoLen = info.len + durEl.length;
      // Re-locate Info element fully (id + size + payload) by scanning the segment
      const infoHead = (() => {
        let o = segment.off;
        while (o < segment.off + segment.len) {
          const r = readId(view, o);
          const sl = readVIntLen(view, o + r.idLen);
          const sz = readVIntValue(view, o + r.idLen, sl);
          if (r.id === ID_INFO) return { off: o, idLen: r.idLen, sizeLen: sl, size: sz };
          o += r.idLen + sl + sz;
        }
        return null;
      })();
      if (!infoHead) return blob;

      const newSizeBytes = encodeVInt(newInfoLen, 8); // fixed 8-byte size for headroom
      const newInfoBytes = new Uint8Array(infoHead.idLen + newSizeBytes.length + newInfoLen);
      // ID
      newInfoBytes.set(bytes.subarray(infoHead.off, infoHead.off + infoHead.idLen), 0);
      // new size
      newInfoBytes.set(newSizeBytes, infoHead.idLen);
      // Duration element
      newInfoBytes.set(durEl, infoHead.idLen + newSizeBytes.length);
      // Existing Info payload
      const oldPayloadStart = infoHead.off + infoHead.idLen + infoHead.sizeLen;
      newInfoBytes.set(
        bytes.subarray(oldPayloadStart, oldPayloadStart + infoHead.size),
        infoHead.idLen + newSizeBytes.length + durEl.length,
      );

      // Splice into the segment.
      const before = bytes.subarray(0, infoHead.off);
      const after = bytes.subarray(oldPayloadStart + infoHead.size);

      // Decide whether to update Segment size. Find Segment header.
      const segHead = (() => {
        let o = 0;
        while (o < bytes.length) {
          const r = readId(view, o);
          const sl = readVIntLen(view, o + r.idLen);
          const sz = readVIntValue(view, o + r.idLen, sl);
          if (r.id === ID_SEGMENT) return { off: o, idLen: r.idLen, sizeLen: sl, size: sz };
          o += r.idLen + sl + sz;
        }
        return null;
      })();

      const delta = newInfoBytes.length - (infoHead.idLen + infoHead.sizeLen + infoHead.size);
      let segHeader = before.subarray(0, segHead ? segHead.off + segHead.idLen + segHead.sizeLen : 0);
      const preSegment = before.subarray(0, segHead ? segHead.off : 0);

      if (segHead) {
        // Check if Segment uses the "unknown size" marker (all 1s).
        const allOnes = (() => {
          for (let i = 0; i < segHead.sizeLen; i++) {
            if (bytes[segHead.off + segHead.idLen + i] !== 0xff &&
                !(i === 0 && bytes[segHead.off + segHead.idLen + i] === (1 << (8 - segHead.sizeLen)) - 1 + (1 << (8 - segHead.sizeLen)))) {
              // Heuristic: WebM streaming uses 0xFF bytes after the length flag.
            }
          }
          // Simpler check: is the payload size larger than the remaining buffer?
          return segHead.size > bytes.length;
        })();

        if (!allOnes) {
          // Rebuild the Segment size field as fixed width 8 so the new payload size fits.
          const newSegPayload = segHead.size + delta;
          const newSegSize = encodeVInt(newSegPayload, 8);
          const newSegHeader = new Uint8Array(segHead.idLen + newSegSize.length);
          newSegHeader.set(bytes.subarray(segHead.off, segHead.off + segHead.idLen), 0);
          newSegHeader.set(newSegSize, segHead.idLen);
          segHeader = new Uint8Array(preSegment.length + newSegHeader.length);
          segHeader.set(preSegment, 0);
          segHeader.set(newSegHeader, preSegment.length);
          // Adjust "before"  — replace pre-info payload after segHead.
          const insideBefore = bytes.subarray(
            segHead.off + segHead.idLen + segHead.sizeLen,
            infoHead.off,
          );
          const beforeNew = new Uint8Array(segHeader.length + insideBefore.length);
          beforeNew.set(segHeader, 0);
          beforeNew.set(insideBefore, segHeader.length);
          const out = new Uint8Array(beforeNew.length + newInfoBytes.length + after.length);
          out.set(beforeNew, 0);
          out.set(newInfoBytes, beforeNew.length);
          out.set(after, beforeNew.length + newInfoBytes.length);
          return new Blob([out], { type: blob.type });
        }
      }

      // Streaming Segment (unknown size) or no Segment found — splice as-is.
      const out = new Uint8Array(before.length + newInfoBytes.length + after.length);
      out.set(before, 0);
      out.set(newInfoBytes, before.length);
      out.set(after, before.length + newInfoBytes.length);
      return new Blob([out], { type: blob.type });
    }
    off += idLen + sizeLen + size;
  }
  return blob;
}
