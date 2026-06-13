import { getSessionUser } from "@/lib/auth";
import { error } from "@/lib/apiAuth";
import { getBlob } from "@/lib/blob";
import * as svc from "@/lib/sessions";
import { RECORDING_DIR } from "@/lib/store";

export const dynamic = "force-dynamic";

// Returns the recording file. With ?inline=1 it is served as `inline` (so a
// <video> tag can play it without forcing a download) plus Accept-Ranges and
// HTTP 206 partial responses for proper seeking. Without the flag it's a
// regular attachment download.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = svc.getRecording(id);
  if (!rec) return error("Recording not found", 404);

  const session = svc.getSession(rec.sessionId);
  if (!session) return error("Recording not found", 404);

  const user = await getSessionUser();
  if (!user || !svc.userCanAccessSession(user, session)) {
    return error("You do not have access to this recording", 403, "forbidden");
  }
  if (rec.status !== "ready" || !rec.storedName) {
    return error("This recording is not ready yet", 409, "not_ready");
  }

  const buf = getBlob(RECORDING_DIR, rec.storedName);
  if (!buf) return error("Recording file is no longer available", 404);

  const url = new URL(req.url);
  const inline = url.searchParams.get("inline") === "1";
  // Derive the download filename from whatever's actually stored (the upload
  // pipeline may have transcoded the original WebM to MP4 in the background).
  const ext = rec.storedName.toLowerCase().endsWith(".mp4") ? "mp4" : "webm";
  const filename = `atom-recording-${session.id}.${ext}`;
  const mime = rec.mime || (ext === "mp4" ? "video/mp4" : "video/webm");
  const total = buf.length;
  const disposition = inline
    ? `inline; filename="${filename}"`
    : `attachment; filename="${filename}"`;

  const range = req.headers.get("range");
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : total - 1;
      if (start <= end && end < total) {
        const slice = buf.subarray(start, end + 1);
        return new Response(new Uint8Array(slice), {
          status: 206,
          headers: {
            "Content-Type": mime,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(slice.length),
            "Content-Disposition": disposition,
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    }
  }

  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": disposition,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
