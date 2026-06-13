import { error, json } from "@/lib/apiAuth";
import * as svc from "@/lib/sessions";

export const dynamic = "force-dynamic";

// Lets the invite page show the session title before the customer commits a
// name. The invite token is itself the access secret, so revealing the title
// and agent name to a holder of the link is expected.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return error("Missing invite token", 400);
  const session = svc.getSessionByInvite(token);
  if (!session) return error("This invite link is invalid or has expired", 404, "bad_invite");
  return json({
    session: {
      title: session.title,
      agentName: session.agentName,
      status: session.status,
      customerLabel: session.customerLabel,
    },
  });
}
