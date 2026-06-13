import assert from "node:assert";
import { beforeEach, describe, it } from "node:test";
import * as svc from "../lib/sessions";
import { getDB, resetDB } from "../lib/store";
import type { User } from "../lib/types";

function agent(): User {
  return getDB().users.find((u) => u.role === "agent")!;
}

beforeEach(() => resetDB());

describe("session lifecycle", () => {
  it("creates a scheduled session with an unguessable invite token", () => {
    const s = svc.createSession(agent(), "Test session", "Cust");
    assert.equal(s.status, "scheduled");
    assert.ok(s.inviteToken.length >= 16);
    assert.equal(svc.getSessionByInvite(s.inviteToken)?.id, s.id);
    assert.ok(svc.listSessionsForAgent(agent().id).some((x) => x.id === s.id));
  });

  it("marks a session live and stamps startedAt only once", () => {
    const s = svc.createSession(agent(), "Live test");
    svc.markSessionLive(s.id);
    const first = svc.getSession(s.id)!;
    assert.equal(first.status, "live");
    assert.ok(first.startedAt);
    const started = first.startedAt;
    svc.markSessionLive(s.id);
    assert.equal(svc.getSession(s.id)!.startedAt, started, "startedAt is stable");
  });

  it("ending a session marks active participants left and finalizes recording", () => {
    const s = svc.createSession(agent(), "End test");
    const p1 = svc.addParticipant({ sessionId: s.id, role: "agent", name: "A", userId: agent().id });
    const p2 = svc.addParticipant({ sessionId: s.id, role: "customer", name: "C" });
    svc.markSessionLive(s.id);
    svc.startRecording(s.id, { id: p1.id, name: "A" });

    svc.endSession(s.id, "A");
    const ended = svc.getSession(s.id)!;
    assert.equal(ended.status, "ended");
    assert.ok(ended.endedAt);
    assert.equal(svc.getParticipant(p1.id)!.state, "left");
    assert.equal(svc.getParticipant(p2.id)!.state, "left");
    const rec = svc.getRecording(ended.recordingId!)!;
    assert.equal(rec.status, "processing", "in-progress recording is finalized on end");
  });
});

describe("participant credentials", () => {
  it("authorizes only the matching rejoin token", () => {
    const s = svc.createSession(agent(), "Auth test");
    const p = svc.addParticipant({ sessionId: s.id, role: "customer", name: "C" });
    assert.ok(svc.authorizeParticipant(s.id, p.id, p.rejoinToken), "correct token passes");
    assert.equal(svc.authorizeParticipant(s.id, p.id, "wrong"), undefined, "wrong token fails");
    assert.equal(svc.authorizeParticipant("ses_other", p.id, p.rejoinToken), undefined, "wrong session fails");
  });

  it("computes connected duration from join/leave", () => {
    const s = svc.createSession(agent(), "Dur test");
    const p = svc.addParticipant({ sessionId: s.id, role: "customer", name: "C" });
    p.joinedAt = new Date(Date.now() - 60_000).toISOString();
    svc.setParticipantState(p.id, "left");
    const ms = svc.participantDurationMs(svc.getParticipant(p.id)!);
    assert.ok(ms >= 59_000 && ms <= 61_000, `~60s, got ${ms}`);
  });
});

describe("chat", () => {
  it("persists and returns messages in chronological order", () => {
    const s = svc.createSession(agent(), "Chat test");
    const from = { id: "p1", name: "A", role: "agent" as const };
    svc.addMessage({ sessionId: s.id, from, text: "first" });
    svc.addMessage({ sessionId: s.id, from, text: "second" });
    const msgs = svc.listMessages(s.id);
    assert.deepEqual(msgs.map((m) => m.text), ["first", "second"]);
  });
});

describe("recordings", () => {
  it("transitions recording → processing → ready", () => {
    const s = svc.createSession(agent(), "Rec test");
    const rec = svc.startRecording(s.id, { id: "p1", name: "A" });
    assert.equal(rec.status, "recording");
    assert.equal(svc.getSession(s.id)!.recordingId, rec.id);
    assert.equal(svc.stopRecording(rec.id)!.status, "processing");
    const done = svc.completeRecording(rec.id, { storedName: "x.webm", mime: "video/webm", size: 1234, durationMs: 5000 });
    assert.equal(done!.status, "ready");
    assert.equal(done!.size, 1234);
    assert.ok(done!.readyAt);
  });
});

describe("access control", () => {
  it("lets the owning agent and any admin access a session, not other agents", () => {
    const a1 = getDB().users.find((u) => u.id === "user_maya")!;
    const a2 = getDB().users.find((u) => u.id === "user_dev")!;
    const admin = getDB().users.find((u) => u.role === "admin")!;
    const s = svc.createSession(a1, "ACL test");
    assert.equal(svc.userCanAccessSession(a1, s), true);
    assert.equal(svc.userCanAccessSession(a2, s), false);
    assert.equal(svc.userCanAccessSession(admin, s), true);
  });
});
