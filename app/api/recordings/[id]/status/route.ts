import { error, json, resolveSessionAccess } from "@/lib/apiAuth";
import * as svc from "@/lib/sessions";
import { recordingView } from "@/lib/view";

export const dynamic = "force-dynamic";

// Polling fallback for recording status (the WS also pushes status live).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = svc.getRecording(id);
  if (!rec) return error("Recording not found", 404);

  const session = svc.getSession(rec.sessionId);
  if (!session) return error("Recording not found", 404);

  const access = await resolveSessionAccess(req, session);
  if (!access) return error("Forbidden", 403, "forbidden");

  return json({ recording: recordingView(rec) });
}
