import { error, json, requireApiUser } from "@/lib/apiAuth";
import { putBlob } from "@/lib/blob";
import { getHub } from "@/lib/rtc/hub";
import * as svc from "@/lib/sessions";
import { RECORDING_DIR } from "@/lib/store";
import { MAX_RECORDING_BYTES } from "@/lib/upload";
import { recordingView } from "@/lib/view";

export const dynamic = "force-dynamic";

// The agent's browser composites the call (its own + the remote stream) and
// uploads the finished file here. Only the owning agent / an admin may upload,
// which finalizes the recording to "ready" and pushes the status to the room.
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

  const mime = file.type && file.type.startsWith("video/") ? file.type : "video/webm";
  const durationMs = Number(form?.get("durationMs")) || undefined;
  const storedName = `${rec.id}.webm`;
  const buf = Buffer.from(await file.arrayBuffer());
  putBlob(RECORDING_DIR, storedName, buf);

  svc.completeRecording(rec.id, { storedName, mime, size: buf.length, durationMs });
  svc.logEvent(
    session.id,
    "recording-ready",
    `Recording ready (${(buf.length / 1048576).toFixed(1)} MB)`,
  );
  getHub().broadcastRecording(session.id);

  const updated = svc.getRecording(rec.id);
  return json({ recording: updated ? recordingView(updated) : null });
}
