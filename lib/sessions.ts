import crypto from "node:crypto";
import { getDB, newId, nowISO, randomToken, saveDB } from "./store";
import type {
  Attachment,
  ChatMessage,
  Participant,
  ParticipantRole,
  Recording,
  Session,
  SessionEvent,
  SessionEventType,
  User,
} from "./types";

// ---------------------------------------------------------------------------
// Service layer: all reads/writes of session state go through here. Pure
// functions over the store (no next/headers, no ws) so it can be exercised by
// the REST handlers, the WebSocket signaling layer, and unit tests alike.
// ---------------------------------------------------------------------------

// --- Sessions --------------------------------------------------------------

export function createSession(
  agent: User,
  title: string,
  customerLabel?: string,
  customerEmail?: string,
  customerPhone?: string,
): Session {
  const session: Session = {
    id: newId("ses"),
    title: title.trim() || "Support session",
    agentId: agent.id,
    agentName: agent.name,
    customerLabel: customerLabel?.trim() || undefined,
    customerEmail: customerEmail?.trim() || undefined,
    customerPhone: customerPhone?.trim() || undefined,
    inviteToken: randomToken(),
    status: "scheduled",
    createdAt: nowISO(),
  };
  const db = getDB();
  db.sessions.unshift(session);
  saveDB();
  logEvent(session.id, "session-created", `Session created by ${agent.name}`, {
    id: agent.id,
    name: agent.name,
    role: agent.role,
  });
  return session;
}

export function getSession(id: string): Session | undefined {
  return getDB().sessions.find((s) => s.id === id);
}

export function getSessionByInvite(token: string): Session | undefined {
  if (!token) return undefined;
  return getDB().sessions.find((s) => s.inviteToken === token);
}

export function listSessionsForAgent(agentId: string): Session[] {
  return getDB().sessions.filter((s) => s.agentId === agentId);
}

export function listAllSessions(): Session[] {
  return getDB().sessions;
}

/** Flip a session to "live" (and stamp startedAt) the first time someone connects. */
export function markSessionLive(sessionId: string): void {
  const session = getSession(sessionId);
  if (!session || session.status === "ended") return;
  if (session.status !== "live") session.status = "live";
  if (!session.startedAt) session.startedAt = nowISO();
  saveDB();
}

export function endSession(id: string, byName: string): Session | undefined {
  const session = getSession(id);
  if (!session || session.status === "ended") return session;
  session.status = "ended";
  session.endedAt = nowISO();
  session.endedByName = byName;
  // Any still-attached participants are now considered to have left.
  for (const p of getDB().participants) {
    if (p.sessionId === id && p.state !== "left") {
      p.state = "left";
      p.leftAt = nowISO();
    }
  }
  // A recording still in progress is finalized into processing.
  for (const r of getDB().recordings) {
    if (r.sessionId === id && r.status === "recording") {
      r.status = "processing";
      r.stoppedAt = nowISO();
    }
  }
  saveDB();
  logEvent(id, "session-ended", `Session ended by ${byName}`);
  return session;
}

// --- Participants ----------------------------------------------------------

export function addParticipant(input: {
  sessionId: string;
  role: ParticipantRole;
  name: string;
  userId?: string;
}): Participant {
  const participant: Participant = {
    id: newId("par"),
    sessionId: input.sessionId,
    role: input.role,
    name: input.name,
    userId: input.userId,
    rejoinToken: randomToken(),
    state: "connected",
    joinedAt: nowISO(),
    micOn: true,
    camOn: true,
  };
  getDB().participants.push(participant);
  saveDB();
  return participant;
}

export function getParticipant(participantId: string): Participant | undefined {
  return getDB().participants.find((p) => p.id === participantId);
}

export function sessionParticipants(sessionId: string): Participant[] {
  return getDB().participants.filter((p) => p.sessionId === sessionId);
}

/** Participants currently in the room (connected or within the reconnect grace window). */
export function activeParticipants(sessionId: string): Participant[] {
  return getDB().participants.filter((p) => p.sessionId === sessionId && p.state !== "left");
}

/** Constant-time check that a rejoin token matches the stored participant. */
export function authorizeParticipant(
  sessionId: string,
  participantId: string,
  rejoinToken: string,
): Participant | undefined {
  const p = getParticipant(participantId);
  if (!p || p.sessionId !== sessionId || !rejoinToken) return undefined;
  const a = Buffer.from(p.rejoinToken);
  const b = Buffer.from(rejoinToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return undefined;
  return p;
}

export function setParticipantState(participantId: string, state: Participant["state"]): void {
  const p = getParticipant(participantId);
  if (!p) return;
  p.state = state;
  if (state === "left" && !p.leftAt) p.leftAt = nowISO();
  if (state === "connected") p.leftAt = undefined;
  saveDB();
}

export function setMedia(
  participantId: string,
  media: { micOn?: boolean; camOn?: boolean },
): Participant | undefined {
  const p = getParticipant(participantId);
  if (!p) return undefined;
  if (typeof media.micOn === "boolean") p.micOn = media.micOn;
  if (typeof media.camOn === "boolean") p.camOn = media.camOn;
  saveDB();
  return p;
}

/** Mark every "live" session that the hub does not actually hold as
 *  "ended". Called at boot — a freshly-booted process holds no rooms, so any
 *  session the DB thinks is live is a zombie from a previous process whose
 *  participants have already been swept. Returns the sessions that were
 *  changed so the caller can log events.
 */
export function endOrphanLiveSessions(holders: ReadonlySet<string>): Session[] {
  const ended: Session[] = [];
  const db = getDB();
  for (const s of db.sessions) {
    if (s.status !== "live") continue;
    if (holders.has(s.id)) continue;
    s.status = "ended";
    if (!s.endedAt) s.endedAt = nowISO();
    if (!s.endedByName) s.endedByName = "system (process restart)";
    // Any recording still in progress finalizes to processing.
    for (const r of db.recordings) {
      if (r.sessionId === s.id && r.status === "recording") {
        r.status = "processing";
        r.stoppedAt = nowISO();
      }
    }
    ended.push(s);
  }
  if (ended.length > 0) saveDB();
  return ended;
}

/** Mark every participant that the hub *thinks* is still in the room as
 *  "left" when no live peer is holding them. Used at startup (process
 *  restart loses in-memory grace timers and leaves zombie "disconnected"
 *  rows in the DB) and periodically as belt-and-suspenders.
 *  Returns the participant ids that were swept so the caller can log events
 *  and broadcast a single "participantLeft" if the room is still around.
 */
export function sweepStaleParticipants(holders: ReadonlySet<string>): Participant[] {
  const swept: Participant[] = [];
  const db = getDB();
  for (const p of db.participants) {
    if (p.state === "left") continue;
    if (holders.has(p.id)) continue;
    const session = db.sessions.find((s) => s.id === p.sessionId);
    // If the session itself was ended, the existing end-session sweep already
    // handled the participant. Anything still "connected"/"disconnected" in a
    // not-ended session with no live peer is a zombie.
    if (!session) continue;
    p.state = "left";
    if (!p.leftAt) p.leftAt = nowISO();
    swept.push(p);
  }
  if (swept.length > 0) saveDB();
  return swept;
}

/** Connected duration for the "who joined, when, how long" record. */
export function participantDurationMs(p: Participant): number {
  const end = p.leftAt ? new Date(p.leftAt).getTime() : Date.now();
  return Math.max(0, end - new Date(p.joinedAt).getTime());
}

// --- Events ----------------------------------------------------------------

export function logEvent(
  sessionId: string,
  type: SessionEventType,
  detail: string,
  actor?: { id: string; name: string; role: ParticipantRole },
): SessionEvent {
  const event: SessionEvent = {
    id: newId("evt"),
    sessionId,
    type,
    ts: nowISO(),
    actorId: actor?.id,
    actorName: actor?.name,
    actorRole: actor?.role,
    detail,
  };
  getDB().events.push(event);
  saveDB();
  return event;
}

export function listEvents(sessionId: string): SessionEvent[] {
  return getDB()
    .events.filter((e) => e.sessionId === sessionId)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

// --- Chat ------------------------------------------------------------------

export function addMessage(input: {
  sessionId: string;
  from: { id: string; name: string; role: ParticipantRole };
  text: string;
  attachmentId?: string;
}): ChatMessage {
  const message: ChatMessage = {
    id: newId("msg"),
    sessionId: input.sessionId,
    fromId: input.from.id,
    fromName: input.from.name,
    fromRole: input.from.role,
    text: input.text,
    attachmentId: input.attachmentId,
    ts: nowISO(),
  };
  getDB().messages.push(message);
  saveDB();
  return message;
}

export function listMessages(sessionId: string): ChatMessage[] {
  return getDB()
    .messages.filter((m) => m.sessionId === sessionId)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

// --- Attachments -----------------------------------------------------------

export function addAttachment(input: Omit<Attachment, "id" | "ts">): Attachment {
  const attachment: Attachment = { ...input, id: newId("att"), ts: nowISO() };
  getDB().attachments.push(attachment);
  saveDB();
  return attachment;
}

export function getAttachment(id: string): Attachment | undefined {
  return getDB().attachments.find((a) => a.id === id);
}

// --- Recordings ------------------------------------------------------------

export function startRecording(
  sessionId: string,
  by: { id: string; name: string },
): Recording {
  const recording: Recording = {
    id: newId("rec"),
    sessionId,
    status: "recording",
    startedById: by.id,
    startedByName: by.name,
    startedAt: nowISO(),
  };
  getDB().recordings.push(recording);
  const session = getSession(sessionId);
  if (session) session.recordingId = recording.id;
  saveDB();
  return recording;
}

export function stopRecording(recordingId: string): Recording | undefined {
  const r = getRecording(recordingId);
  if (!r || r.status !== "recording") return r;
  r.status = "processing";
  r.stoppedAt = nowISO();
  saveDB();
  return r;
}

export function completeRecording(
  recordingId: string,
  file: { storedName: string; mime: string; size: number; durationMs?: number },
): Recording | undefined {
  const r = getRecording(recordingId);
  if (!r) return undefined;
  r.status = "ready";
  r.readyAt = nowISO();
  r.storedName = file.storedName;
  r.mime = file.mime;
  r.size = file.size;
  if (file.durationMs) r.durationMs = file.durationMs;
  saveDB();
  return r;
}

export function failRecording(recordingId: string, error: string): Recording | undefined {
  const r = getRecording(recordingId);
  if (!r) return undefined;
  r.status = "failed";
  r.error = error;
  saveDB();
  return r;
}

export function getRecording(id: string): Recording | undefined {
  return getDB().recordings.find((r) => r.id === id);
}

export function listRecordings(sessionId: string): Recording[] {
  return getDB().recordings.filter((r) => r.sessionId === sessionId);
}

// --- Access control --------------------------------------------------------

/** Agent owns the session, or the requester is an admin. */
export function userCanAccessSession(user: User, session: Session): boolean {
  return user.role === "admin" || session.agentId === user.id;
}
