import assert from "node:assert";
import { beforeEach, describe, it } from "node:test";
import * as svc from "../lib/sessions";
import { getDB, resetDB } from "../lib/store";
import { sessionDetail, sessionSummary } from "../lib/view";

beforeEach(() => resetDB());

describe("serializers", () => {
  it("summary reports participant counts and computed duration", () => {
    const agent = getDB().users.find((u) => u.role === "agent")!;
    const s = svc.createSession(agent, "View test");
    svc.addParticipant({ sessionId: s.id, role: "agent", name: "A", userId: agent.id });
    svc.addParticipant({ sessionId: s.id, role: "customer", name: "C" });
    svc.markSessionLive(s.id);

    const sum = sessionSummary(svc.getSession(s.id)!);
    assert.equal(sum.participantCount, 2);
    assert.equal(sum.activeCount, 2);
    assert.ok(sum.durationMs >= 0);
    assert.equal(sum.recording, null);
  });

  it("detail bundles participants, events, messages and recordings", () => {
    const agent = getDB().users.find((u) => u.role === "agent")!;
    const s = svc.createSession(agent, "Detail test");
    const p = svc.addParticipant({ sessionId: s.id, role: "customer", name: "C" });
    svc.addMessage({ sessionId: s.id, from: { id: p.id, name: "C", role: "customer" }, text: "hi" });
    svc.startRecording(s.id, { id: p.id, name: "C" });

    const detail = sessionDetail(svc.getSession(s.id)!);
    assert.equal(detail.participants.length, 1);
    assert.ok(detail.events.length >= 1, "session-created event present");
    assert.equal(detail.messages.length, 1);
    assert.equal(detail.recordings.length, 1);
    assert.equal(detail.messages[0].text, "hi");
  });
});
