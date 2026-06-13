import { error, resolveSessionAccess } from "@/lib/apiAuth";
import { getBlob } from "@/lib/blob";
import * as svc from "@/lib/sessions";
import { UPLOAD_DIR } from "@/lib/store";

export const dynamic = "force-dynamic";

// Serves a shared file. Access is restricted to participants of the file's
// session (customers via ?pid=&t= credentials) or the owning agent / an admin.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const attachment = svc.getAttachment(id);
  if (!attachment) return error("File not found", 404);

  const session = svc.getSession(attachment.sessionId);
  if (!session) return error("File not found", 404);

  const access = await resolveSessionAccess(req, session);
  if (!access) return error("You do not have access to this file", 403, "forbidden");

  const buf = getBlob(UPLOAD_DIR, attachment.storedName);
  if (!buf) return error("File is no longer available", 404);

  const inline = attachment.mime.startsWith("image/") || attachment.mime === "application/pdf";
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": attachment.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
