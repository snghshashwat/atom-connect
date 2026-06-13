import * as svc from "./sessions";
import type { Recording, Session } from "./types";

// Serializers that turn store entities into the DTOs the UI consumes. Centralized
// so pages, REST handlers, and the admin dashboard all present consistent shapes.

export function sessionDurationMs(session: Session): number {
  if (!session.startedAt) return 0;
  const end = session.endedAt ? new Date(session.endedAt).getTime() : Date.now();
  return Math.max(0, end - new Date(session.startedAt).getTime());
}

export function recordingView(r: Recording) {
  return {
    id: r.id,
    status: r.status,
    startedByName: r.startedByName,
    startedAt: r.startedAt,
    stoppedAt: r.stoppedAt,
    readyAt: r.readyAt,
    durationMs: r.durationMs,
    size: r.size,
    hasFile: !!r.storedName,
    mime: r.mime,
    format: r.storedName?.endsWith(".mp4") ? "mp4" : r.storedName?.endsWith(".webm") ? "webm" : undefined,
  };
}

export function sessionSummary(session: Session) {
  const participants = svc.sessionParticipants(session.id);
  const active = participants.filter((p) => p.state !== "left");
  const recording = session.recordingId ? svc.getRecording(session.recordingId) : undefined;
  return {
    id: session.id,
    title: session.title,
    status: session.status,
    agentId: session.agentId,
    agentName: session.agentName,
    customerLabel: session.customerLabel,
    customerEmail: session.customerEmail,
    customerPhone: session.customerPhone,
    inviteToken: session.inviteToken,
    createdAt: session.createdAt,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    endedByName: session.endedByName,
    durationMs: sessionDurationMs(session),
    participantCount: participants.length,
    activeCount: active.length,
    recording: recording ? recordingView(recording) : null,
  };
}

export function sessionDetail(session: Session) {
  const participants = svc.sessionParticipants(session.id).map((p) => ({
    id: p.id,
    role: p.role,
    name: p.name,
    state: p.state,
    micOn: p.micOn,
    camOn: p.camOn,
    joinedAt: p.joinedAt,
    leftAt: p.leftAt,
    durationMs: svc.participantDurationMs(p),
  }));
  const messages = svc.listMessages(session.id).map((m) => {
    const att = m.attachmentId ? svc.getAttachment(m.attachmentId) : undefined;
    return {
      id: m.id,
      fromName: m.fromName,
      fromRole: m.fromRole,
      text: m.text,
      ts: m.ts,
      attachment: att ? { id: att.id, name: att.name, mime: att.mime, size: att.size } : undefined,
    };
  });
  return {
    ...sessionSummary(session),
    participants,
    events: svc.listEvents(session.id),
    messages,
    recordings: svc.listRecordings(session.id).map(recordingView),
  };
}
