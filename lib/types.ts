// Domain model for Atom Connect — the real-time video support platform.
// Persisted entities live in the JSON/in-memory store (lib/store.ts).

export type UserRole = "agent" | "admin";
export type ParticipantRole = "agent" | "admin" | "customer";

export interface User {
  id: string;
  name: string;
  email: string;
  /** Demo-only plaintext credential. Swap for a hash in production. */
  password: string;
  role: UserRole;
  /** Hex color used for avatar fallback. */
  color: string;
}

export type SessionStatus = "scheduled" | "live" | "ended";

export interface Session {
  id: string;
  title: string;
  agentId: string;
  agentName: string;
  /** Optional label for the expected customer (shown to the agent). */
  customerLabel?: string;
  /** Optional customer email — used to send the invite via mailto:. */
  customerEmail?: string;
  /** Optional customer phone in E.164 (e.g. +911234567890) — used for WhatsApp. */
  customerPhone?: string;
  /** Unguessable token embedded in the shareable invite link. */
  inviteToken: string;
  status: SessionStatus;
  createdAt: string;
  /** Set the first time a participant goes live. */
  startedAt?: string;
  endedAt?: string;
  endedByName?: string;
  /** Id of the most recent recording for this session, if any. */
  recordingId?: string;
}

export type ParticipantState = "connected" | "disconnected" | "left";

export interface Participant {
  id: string;
  sessionId: string;
  role: ParticipantRole;
  name: string;
  /** Present for agent/admin participants (links to a User). */
  userId?: string;
  /** Secret used to re-authorize the participant on reconnect. Never sent to other peers. */
  rejoinToken: string;
  state: ParticipantState;
  joinedAt: string;
  leftAt?: string;
  micOn: boolean;
  camOn: boolean;
}

export type SessionEventType =
  | "session-created"
  | "joined"
  | "reconnected"
  | "disconnected"
  | "left"
  | "mic-changed"
  | "cam-changed"
  | "recording-started"
  | "recording-stopped"
  | "recording-ready"
  | "chat"
  | "file-shared"
  | "session-ended";

export interface SessionEvent {
  id: string;
  sessionId: string;
  type: SessionEventType;
  ts: string;
  actorId?: string;
  actorName?: string;
  actorRole?: ParticipantRole;
  /** Human-readable summary for the event log. */
  detail: string;
}

export interface Attachment {
  id: string;
  sessionId: string;
  /** Original filename, sanitized for display. */
  name: string;
  /** Random on-disk name (no path traversal). */
  storedName: string;
  mime: string;
  size: number;
  uploadedById: string;
  uploadedByName: string;
  ts: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  fromId: string;
  fromName: string;
  fromRole: ParticipantRole;
  text: string;
  attachmentId?: string;
  ts: string;
}

export type RecordingStatus = "recording" | "processing" | "ready" | "failed";

export interface Recording {
  id: string;
  sessionId: string;
  status: RecordingStatus;
  startedById: string;
  startedByName: string;
  startedAt: string;
  stoppedAt?: string;
  readyAt?: string;
  storedName?: string;
  mime?: string;
  size?: number;
  durationMs?: number;
  error?: string;
}

export interface DB {
  users: User[];
  sessions: Session[];
  participants: Participant[];
  events: SessionEvent[];
  messages: ChatMessage[];
  attachments: Attachment[];
  recordings: Recording[];
}
