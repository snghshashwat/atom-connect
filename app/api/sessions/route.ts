import { error, json, requireApiUser } from "@/lib/apiAuth";
import * as svc from "@/lib/sessions";
import { sessionSummary } from "@/lib/view";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const sessions =
    auth.user.role === "admin"
      ? svc.listAllSessions()
      : svc.listSessionsForAgent(auth.user.id);
  return json({ sessions: sessions.map(sessionSummary) });
}

export async function POST(req: Request) {
  const auth = await requireApiUser("agent", "admin");
  if ("response" in auth) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { title?: string; customerLabel?: string };
  const title = (body.title || "").toString().slice(0, 120).trim();
  const customerLabel = body.customerLabel
    ? body.customerLabel.toString().slice(0, 80).trim()
    : undefined;
  if (!title) return error("A session title is required", 400);

  const session = svc.createSession(auth.user, title, customerLabel);
  return json({ session: sessionSummary(session) }, 201);
}
