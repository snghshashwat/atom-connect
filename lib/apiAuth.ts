import { NextResponse } from "next/server";
import { getSessionUser } from "./auth";
import * as svc from "./sessions";
import type { Participant, Session, User, UserRole } from "./types";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function error(message: string, status = 400, code?: string): NextResponse {
  return NextResponse.json({ error: message, code }, { status });
}

/** Returns the logged-in user, or a 401 response to return from the handler. */
export async function requireApiUser(
  ...roles: UserRole[]
): Promise<{ user: User } | { response: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return { response: error("Authentication required", 401, "unauthenticated") };
  if (roles.length && !roles.includes(user.role)) {
    return { response: error("You do not have permission to do this", 403, "forbidden") };
  }
  return { user };
}

export type SessionAccessor =
  | { kind: "user"; user: User }
  | { kind: "participant"; participant: Participant };

/**
 * Resolve who is acting on a session. An agent/admin is authenticated by the
 * session cookie (and must own the session, unless admin). A customer is
 * authenticated by their participant credentials, supplied either as headers
 * (x-participant-id / x-rejoin-token) for fetch() or as query params
 * (pid / t) for <img>/<a> requests that cannot set headers.
 */
export async function resolveSessionAccess(
  req: Request,
  session: Session,
): Promise<SessionAccessor | null> {
  const user = await getSessionUser();
  if (user && svc.userCanAccessSession(user, session)) {
    return { kind: "user", user };
  }
  const url = new URL(req.url);
  const participantId = req.headers.get("x-participant-id") || url.searchParams.get("pid");
  const rejoinToken = req.headers.get("x-rejoin-token") || url.searchParams.get("t");
  if (participantId && rejoinToken) {
    const participant = svc.authorizeParticipant(session.id, participantId, rejoinToken);
    if (participant) return { kind: "participant", participant };
  }
  return null;
}
