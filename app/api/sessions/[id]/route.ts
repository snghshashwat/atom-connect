import { getSessionUser } from "@/lib/auth";
import { error, json } from "@/lib/apiAuth";
import * as svc from "@/lib/sessions";
import { sessionDetail } from "@/lib/view";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = svc.getSession(id);
  if (!session) return error("Session not found", 404);

  const user = await getSessionUser();
  if (!user || !svc.userCanAccessSession(user, session)) {
    return error("You do not have access to this session", 403, "forbidden");
  }
  return json({ session: sessionDetail(session) });
}
