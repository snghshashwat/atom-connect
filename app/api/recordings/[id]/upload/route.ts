import fs from "node:fs";
import path from "node:path";
import { error, json, requireApiUser } from "@/lib/apiAuth";
import { getBlob, putBlob } from "@/lib/blob";
import { getHub } from "@/lib/rtc/hub";
import * as svc from "@/lib/sessions";
import { RECORDING_DIR, fsIsWritable } from "@/lib/store";
import { MAX_RECORDING_BYTES } from "@/lib/upload";
import { ffmpegAvailable, transcodeWebmToMp4 } from "@/lib/transcode";
import { recordingView } from "@/lib/view";

export const dynamic = "force-dynamic";

// The agent's browser composites the call (its own + the remote stream) and
// uploads the finished file here. Only the owning agent / an admin may upload.
//
// Pipeline:
//   1. Save the WebM upload to disk (or the in-memory blob store).
//   2. Mark the recording "processing" and broadcast.
//   3. Kick off an ffmpeg WebM → MP4 transcode in the background. When it
//      finishes the recording flips to "ready" with mime=video/mp4 — so the
//      downloaded file plays in QuickTime, Windows Media Player, iOS, etc.
//   4. If ffmpeg isn't available (e.g. ffmpeg-static failed to install on
//      this host) we still mark the recording ready as WebM so the in-browser
//      player keeps working — the file just won't open in native desktop
//      players on macOS/Windows.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = svc.getRecording(id);
  if (!rec) return error("Recording not found", 404);

  const session = svc.getSession(rec.sessionId);
  if (!session) return error("Session not found", 404);

  const auth = await requireApiUser("agent", "admin");
  if ("response" in auth) return auth.response;
  if (!svc.userCanAccessSession(auth.user, session)) {
    return error("You do not own this session", 403, "forbidden");
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return error("No recording provided", 400);
  if (file.size === 0) {
    svc.failRecording(rec.id, "Empty recording");
    getHub().broadcastRecording(session.id);
    return error("Recording was empty", 400);
  }
  if (file.size > MAX_RECORDING_BYTES) return error("Recording too large", 413);

  const durationMs = Number(form?.get("durationMs")) || undefined;
  const webmStored = `${rec.id}.webm`;
  const buf = Buffer.from(await file.arrayBuffer());
  putBlob(RECORDING_DIR, webmStored, buf);

  // Stage 1: mark ready as WebM so the in-browser player works immediately.
  svc.completeRecording(rec.id, {
    storedName: webmStored,
    mime: "video/webm",
    size: buf.length,
    durationMs,
  });
  svc.logEvent(
    session.id,
    "recording-ready",
    `Recording ready (${(buf.length / 1048576).toFixed(1)} MB)`,
  );
  getHub().broadcastRecording(session.id);

  // Stage 2: try to transcode to MP4 in the background. We don't await this
  // so the upload response returns quickly; the dashboard will poll the
  // recording status and pick up the new mime when the transcode lands.
  if (ffmpegAvailable() && fsIsWritable()) {
    void transcodeInBackground(rec.id, webmStored, durationMs);
  }

  const updated = svc.getRecording(rec.id);
  return json({ recording: updated ? recordingView(updated) : null });
}

async function transcodeInBackground(
  recordingId: string,
  webmStored: string,
  durationMs: number | undefined,
): Promise<void> {
  const inputPath = path.join(RECORDING_DIR, webmStored);
  const mp4Name = `${recordingId}.mp4`;
  const outputPath = path.join(RECORDING_DIR, mp4Name);

  // If the webm only lives in-memory (read-only host), write it out first so
  // ffmpeg can read it. On normal hosts putBlob already wrote it to disk.
  if (!fs.existsSync(inputPath)) {
    const mem = getBlob(RECORDING_DIR, webmStored);
    if (!mem) {
      console.warn(`[transcode] webm source missing for ${recordingId}`);
      return;
    }
    fs.mkdirSync(RECORDING_DIR, { recursive: true });
    fs.writeFileSync(inputPath, mem);
  }

  const result = await transcodeWebmToMp4(inputPath, outputPath);
  if (!result.ok) {
    console.warn(`[transcode] ${recordingId} stayed WebM: ${result.error}`);
    return;
  }

  const session = svc.getRecording(recordingId);
  if (!session) return;

  svc.completeRecording(recordingId, {
    storedName: mp4Name,
    mime: "video/mp4",
    size: result.size ?? 0,
    durationMs,
  });

  // Clean up the WebM original — the MP4 is the canonical download now.
  try {
    fs.unlinkSync(inputPath);
  } catch {
    /* ignore */
  }

  const rec = svc.getRecording(recordingId);
  if (rec) {
    svc.logEvent(
      rec.sessionId,
      "recording-ready",
      `Recording transcoded to MP4 (${((result.size ?? 0) / 1048576).toFixed(1)} MB)`,
    );
    getHub().broadcastRecording(rec.sessionId);
  }
}
