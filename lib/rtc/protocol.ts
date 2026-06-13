// Wire protocol shared by the browser client and the WebSocket signaling server.
// mediasoup-specific payloads (rtpCapabilities, dtlsParameters, …) are kept as
// opaque JSON here so this module stays free of server-only imports; the client
// and server cast them to mediasoup(-client) types at the edges.

export type ParticipantRole = "agent" | "admin" | "customer";
export type ParticipantState = "connected" | "disconnected" | "left";
export type SessionStatus = "scheduled" | "live" | "ended";
export type RecordingStatus = "recording" | "processing" | "ready" | "failed";

export interface PublicParticipant {
  id: string;
  role: ParticipantRole;
  name: string;
  state: ParticipantState;
  micOn: boolean;
  camOn: boolean;
}

export interface PublicSession {
  id: string;
  title: string;
  status: SessionStatus;
  agentName: string;
  customerLabel?: string;
  startedAt?: string;
}

export interface PublicRecording {
  id: string;
  status: RecordingStatus;
  startedByName: string;
  startedAt: string;
  readyAt?: string;
  durationMs?: number;
}

export interface PublicAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
}

export interface PublicMessage {
  id: string;
  fromId: string;
  fromName: string;
  fromRole: ParticipantRole;
  text: string;
  ts: string;
  attachment?: PublicAttachment;
}

export interface ProducerInfo {
  producerId: string;
  participantId: string;
  kind: "audio" | "video";
}

// JSON blobs handed straight to mediasoup / mediasoup-client.
type Json = Record<string, unknown>;

// --- Client → Server -------------------------------------------------------
export type ClientMessage =
  | { type: "hello"; sessionId: string; participantId: string; rejoinToken: string }
  | { type: "createTransport"; rid: string; direction: "send" | "recv" }
  | { type: "connectTransport"; rid: string; transportId: string; dtlsParameters: Json }
  | {
      type: "produce";
      rid: string;
      transportId: string;
      kind: "audio" | "video";
      rtpParameters: Json;
      appData?: Json;
    }
  | { type: "closeProducer"; producerId: string }
  | {
      type: "consume";
      rid: string;
      transportId: string;
      producerId: string;
      rtpCapabilities: Json;
    }
  | { type: "resumeConsumer"; rid: string; consumerId: string }
  | { type: "media"; micOn?: boolean; camOn?: boolean }
  | { type: "chat"; text: string; attachmentId?: string }
  | { type: "recording"; action: "start" | "stop" }
  | { type: "endSession" }
  | { type: "leave" }
  | { type: "ping" };

// --- Server → Client -------------------------------------------------------
export type ServerMessage =
  | {
      type: "welcome";
      you: PublicParticipant;
      session: PublicSession;
      participants: PublicParticipant[];
      producers: ProducerInfo[];
      routerRtpCapabilities: Json;
      recording: PublicRecording | null;
      messages: PublicMessage[];
    }
  | { type: "error"; code: string; message: string; rid?: string; fatal?: boolean }
  | {
      type: "transportCreated";
      rid: string;
      direction: "send" | "recv";
      id: string;
      iceParameters: Json;
      iceCandidates: Json;
      dtlsParameters: Json;
    }
  | { type: "transportConnected"; rid: string }
  | { type: "produced"; rid: string; id: string }
  | {
      type: "consumed";
      rid: string;
      id: string;
      producerId: string;
      participantId: string;
      kind: "audio" | "video";
      rtpParameters: Json;
    }
  | { type: "consumerResumed"; rid: string }
  | { type: "newProducer"; producerId: string; participantId: string; kind: "audio" | "video" }
  | { type: "producerClosed"; producerId: string; participantId: string }
  | { type: "participantJoined"; participant: PublicParticipant }
  | { type: "participantUpdated"; participant: PublicParticipant }
  | { type: "participantLeft"; participantId: string }
  | { type: "chat"; message: PublicMessage }
  | { type: "recordingState"; recording: PublicRecording | null }
  | { type: "sessionEnded"; byName: string }
  | { type: "pong" };

export const RECONNECT_GRACE_MS = 20_000;
