// Client-safe DTO shapes mirroring the serializers in lib/view.ts. Kept separate
// so client components can import the types without pulling in server-only code.

export type SessionStatus = "scheduled" | "live" | "ended";
export type RecordingStatus = "recording" | "processing" | "ready" | "failed";
export type ParticipantRole = "agent" | "admin" | "customer";

export interface RecordingDTO {
  id: string;
  status: RecordingStatus;
  startedByName: string;
  startedAt: string;
  stoppedAt?: string;
  readyAt?: string;
  durationMs?: number;
  size?: number;
  hasFile: boolean;
  mime?: string;
  format?: "mp4" | "webm";
}

export interface SessionSummaryDTO {
  id: string;
  title: string;
  status: SessionStatus;
  agentId: string;
  agentName: string;
  customerLabel?: string;
  customerEmail?: string;
  customerPhone?: string;
  inviteToken: string;
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
  endedByName?: string;
  durationMs: number;
  participantCount: number;
  activeCount: number;
  recording: RecordingDTO | null;
}

export interface ParticipantDTO {
  id: string;
  role: ParticipantRole;
  name: string;
  state: "connected" | "disconnected" | "left";
  micOn: boolean;
  camOn: boolean;
  joinedAt: string;
  leftAt?: string;
  durationMs: number;
}

export interface EventDTO {
  id: string;
  type: string;
  ts: string;
  actorName?: string;
  actorRole?: ParticipantRole;
  detail: string;
}

export interface MessageDTO {
  id: string;
  fromName: string;
  fromRole: ParticipantRole;
  text: string;
  ts: string;
  attachment?: { id: string; name: string; mime: string; size: number };
}

export interface SessionDetailDTO extends SessionSummaryDTO {
  participants: ParticipantDTO[];
  events: EventDTO[];
  messages: MessageDTO[];
  recordings: RecordingDTO[];
}
