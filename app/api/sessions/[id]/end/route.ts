import { getSessionUser } from "@/lib/auth";
import { error, json } from "@/lib/apiAuth";
import { getHub } from "@/lib/rtc/hub";
import * as svc from "@/lib/sessions";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = svc.getSession(id);
  if (!session) return error("Session not found", 404);

  const user = await getSessionUser();
  if (!user || !svc.userCanAccessSession(user, session)) {
    return error("Only the owning agent or an admin can end this session", 403, "forbidden");
  }

  getHub().endSession(id, user.name);
  return json({ ok: true });
}
