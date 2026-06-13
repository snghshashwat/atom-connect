import { error, json, resolveSessionAccess } from "@/lib/apiAuth";
import { putBlob } from "@/lib/blob";
import * as svc from "@/lib/sessions";
import { UPLOAD_DIR, newId } from "@/lib/store";
import { ALLOWED_FILE_MIME, MAX_FILE_BYTES, extForMime, sanitizeFilename } from "@/lib/upload";

export const dynamic = "force-dynamic";

// In-call file sharing. Any participant of an active session can upload; the
// resulting attachment id is then referenced from a chat message over the WS.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = svc.getSession(id);
  if (!session) return error("Session not found", 404);

  const access = await resolveSessionAccess(req, session);
  if (!access) return error("You are not a participant of this session", 403, "forbidden");
  if (session.status === "ended") return error("This session has ended", 410, "ended");

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return error("No file provided", 400);
  if (file.size === 0) return error("File is empty", 400);
  if (file.size > MAX_FILE_BYTES) return error("File too large (max 25 MB)", 413);

  const mime = file.type || "application/octet-stream";
  if (!ALLOWED_FILE_MIME.has(mime)) return error("This file type is not allowed", 415, "bad_type");

  const displayName = sanitizeFilename(file.name || "file");
  const storedName = `${newId("file")}${extForMime(mime, file.name || "")}`;
  const buf = Buffer.from(await file.arrayBuffer());
  putBlob(UPLOAD_DIR, storedName, buf);

  const uploader =
    access.kind === "user"
      ? { id: access.user.id, name: access.user.name }
      : { id: access.participant.id, name: access.participant.name };

  const attachment = svc.addAttachment({
    sessionId: session.id,
    name: displayName,
    storedName,
    mime,
    size: buf.length,
    uploadedById: uploader.id,
    uploadedByName: uploader.name,
  });

  return json(
    { attachment: { id: attachment.id, name: attachment.name, mime: attachment.mime, size: attachment.size } },
    201,
  );
}
