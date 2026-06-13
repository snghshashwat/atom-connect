import { getSessionUser } from "@/lib/auth";
import { error, json } from "@/lib/apiAuth";
import * as svc from "@/lib/sessions";
import type { ParticipantRole } from "@/lib/types";

export const dynamic = "force-dynamic";

// Mints a participant for a session. Customers authenticate with the session's
// invite token; agents/admins authenticate with their session cookie and must
// own (or be admin over) the session. Returns the per-participant rejoin token
// the client uses to open the signaling WebSocket and to reconnect.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    inviteToken?: string;
    sessionId?: string;
    name?: string;
  };
  const inviteToken = body.inviteToken?.toString();
  const sessionId = body.sessionId?.toString();
  const nameInput = (body.name || "").toString().slice(0, 60).trim();

  let session;
  let role: ParticipantRole;
  let name: string;
  let userId: string | undefined;

  if (inviteToken) {
    session = svc.getSessionByInvite(inviteToken);
    if (!session) return error("This invite link is invalid or has expired", 404, "bad_invite");
    role = "customer";
    name = nameInput || "Customer";
  } else if (sessionId) {
    session = svc.getSession(sessionId);
    if (!session) return error("Session not found", 404);
    const user = await getSessionUser();
    if (!user || !svc.userCanAccessSession(user, session)) {
      return error("You do not have access to this session", 403, "forbidden");
    }
    role = user.role === "admin" ? "admin" : "agent";
    name = user.name;
    userId = user.id;
  } else {
    return error("An invite token or session id is required", 400);
  }

  if (session.status === "ended") {
    return error("This session has already ended", 410, "ended");
  }

  const participant = svc.addParticipant({ sessionId: session.id, role, name, userId });
  return json({
    session: {
      id: session.id,
      title: session.title,
      status: session.status,
      agentName: session.agentName,
      customerLabel: session.customerLabel,
    },
    you: {
      id: participant.id,
      participantId: participant.id,
      role: participant.role,
      name: participant.name,
      rejoinToken: participant.rejoinToken,
    },
  });
}
