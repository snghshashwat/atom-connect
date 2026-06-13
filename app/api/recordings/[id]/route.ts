import { getSessionUser } from "@/lib/auth";
import { error } from "@/lib/apiAuth";
import { getBlob } from "@/lib/blob";
import * as svc from "@/lib/sessions";
import { RECORDING_DIR } from "@/lib/store";

export const dynamic = "force-dynamic";

// Downloads a finished recording. Restricted to the owning agent / an admin.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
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

  const filename = `atom-recording-${session.id}.webm`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": rec.mime || "video/webm",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
}
