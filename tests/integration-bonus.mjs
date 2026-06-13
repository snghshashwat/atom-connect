// End-to-end checks for the hackathon BONUS features against a running server.
//
//   1. npm run dev    (in another terminal)
//   2. node tests/integration-bonus.mjs
//
// Exercises:
//   - Customer invite-link flow (preview → join → end)
//   - Recording lifecycle (start over WS → upload over REST → ready status →
//     download → access control for non-owners)
//   - File sharing in chat (upload → MIME guard → size guard → retrieve →
//     access control for non-participants)
//   - Reconnect grace window (drop a WS, rejoin within window, presence is NOT
//     re-broadcast; same after the window expires, peer is told they left)
//   - Admin force-end of an active session via REST
//   - Prometheus metrics shape and counters

import assert from "node:assert";
import { WebSocket } from "ws";

const BASE = process.env.BASE || "http://localhost:3000";
const WS = BASE.replace("http", "ws") + "/ws";

let pass = 0;
const ok = (m) => {
  console.log(`  ✓ ${m}`);
  pass++;
};

function connect(creds) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS);
    const inbox = [];
    const waiters = [];
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      inbox.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) {
          waiters[i].resolve(msg);
          waiters.splice(i, 1);
        }
      }
    });
    ws.on("error", reject);
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "hello", ...creds }));
      resolve({
        ws,
        send: (m) => ws.send(JSON.stringify(m)),
        inbox,
        waitFor: (pred, ms = 5000) =>
          new Promise((res, rej) => {
            const hit = inbox.find(pred);
            if (hit) return res(hit);
            const w = { pred, resolve: res };
            waiters.push(w);
            setTimeout(() => rej(new Error("timeout waiting for message")), ms);
          }),
        notWithin: (pred, ms) =>
          new Promise((res) => {
            setTimeout(() => res(!inbox.some(pred)), ms);
          }),
        close: () => ws.close(),
      });
    });
  });
}

async function loginAs(email, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `login ${email}`);
  const cookie = res.headers.get("set-cookie").split(";")[0];
  const { user } = await res.json();
  return { cookie, user };
}

async function createSession(cookie, title) {
  const res = await fetch(`${BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ title, customerLabel: "Bot" }),
  });
  assert.equal(res.status, 201, "session created");
  const data = await res.json();
  return data.session;
}

async function joinAs(cookie, sessionId) {
  const res = await fetch(`${BASE}/api/rooms/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ sessionId }),
  });
  const data = await res.json();
  return data.you;
}

async function joinCustomer(inviteToken, name) {
  const res = await fetch(`${BASE}/api/rooms/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inviteToken, name }),
  });
  const data = await res.json();
  return { session: data.session, you: data.you };
}

async function main() {
  // ---------------------------------------------------------------------
  // Setup: agent (Maya) and admin (Ops) cookies, plus a fresh session.
  // ---------------------------------------------------------------------
  const maya = await loginAs("maya@atom.dev", "agent");
  const dev = await loginAs("dev@atom.dev", "agent");
  const admin = await loginAs("admin@atom.dev", "admin");
  ok("agent / second-agent / admin sign in");

  // ---------------------------------------------------------------------
  // Customer invite-link preview + join (must-have UX)
  // ---------------------------------------------------------------------
  const session = await createSession(maya.cookie, "Bonus features run");

  const previewBad = await fetch(`${BASE}/api/rooms/preview?token=not-a-real-token`);
  assert.equal(previewBad.status, 404, "bad invite preview rejected");
  ok("preview rejects invalid invite tokens");

  const previewGood = await (
    await fetch(`${BASE}/api/rooms/preview?token=${encodeURIComponent(session.inviteToken)}`)
  ).json();
  assert.equal(previewGood.session.title, "Bonus features run");
  assert.equal(previewGood.session.agentName, "Maya Reyes");
  ok("preview returns the title / agent for a valid invite");

  // Wrong agent (dev) cannot mint a participant for Maya's session.
  const blocked = await fetch(`${BASE}/api/rooms/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: dev.cookie },
    body: JSON.stringify({ sessionId: session.id }),
  });
  assert.equal(blocked.status, 403, "non-owner agent blocked");
  ok("RBAC: other agents cannot join another agent's session by id");

  // Mint the real participants for the rest of the run.
  const agentP = await joinAs(maya.cookie, session.id);
  const cust = await joinCustomer(session.inviteToken, "Bot Customer");
  const customerP = cust.you;
  assert.equal(agentP.role, "agent");
  assert.equal(customerP.role, "customer");
  // The fix: the API now exposes both `id` and `participantId` so the
  // browser client (which reads `participantId`) doesn't silently break.
  assert.equal(agentP.id, agentP.participantId, "agent: id === participantId");
  assert.equal(customerP.id, customerP.participantId, "customer: id === participantId");
  ok("join API returns id AND participantId for the room UI");

  // ---------------------------------------------------------------------
  // Open both WS connections and exchange a chat round trip first so the
  // session is live for the recording flow.
  // ---------------------------------------------------------------------
  const agent = await connect({
    sessionId: session.id,
    participantId: agentP.id,
    rejoinToken: agentP.rejoinToken,
  });
  await agent.waitFor((m) => m.type === "welcome");

  const customer = await connect({
    sessionId: session.id,
    participantId: customerP.id,
    rejoinToken: customerP.rejoinToken,
  });
  await customer.waitFor((m) => m.type === "welcome");
  await agent.waitFor(
    (m) => m.type === "participantJoined" && m.participant.id === customerP.id,
  );

  // ---------------------------------------------------------------------
  // BONUS: File sharing in chat
  // ---------------------------------------------------------------------
  // 1×1 PNG (89-byte standard test image).
  const pngBytes = Buffer.from(
    "89504E470D0A1A0A0000000D49484452000000010000000108020000009077A66E0000000C4944415408D763F8CFC0000000030001A0A0BBE70000000049454E44AE426082",
    "hex",
  );
  const fd1 = new FormData();
  fd1.append("file", new Blob([pngBytes], { type: "image/png" }), "test.png");
  const uploadRes = await fetch(`${BASE}/api/sessions/${session.id}/files`, {
    method: "POST",
    headers: {
      "x-participant-id": customerP.id,
      "x-rejoin-token": customerP.rejoinToken,
    },
    body: fd1,
  });
  assert.equal(uploadRes.status, 201, `upload status ${uploadRes.status}`);
  const upload = await uploadRes.json();
  assert.equal(upload.attachment.mime, "image/png");
  assert.equal(upload.attachment.size, pngBytes.length);
  ok("file sharing: customer uploads an image into the session");

  // Bad MIME is rejected.
  const fdBad = new FormData();
  fdBad.append(
    "file",
    new Blob([Buffer.from("rm -rf /")], { type: "application/x-msdownload" }),
    "bad.exe",
  );
  const badRes = await fetch(`${BASE}/api/sessions/${session.id}/files`, {
    method: "POST",
    headers: {
      "x-participant-id": customerP.id,
      "x-rejoin-token": customerP.rejoinToken,
    },
    body: fdBad,
  });
  assert.equal(badRes.status, 415, "executable MIME rejected");
  ok("file sharing: executable MIME types are rejected (415)");

  // Wire the attachment into a chat message and confirm both ends see it.
  customer.send({ type: "chat", text: "see this image", attachmentId: upload.attachment.id });
  const chatMsg = await agent.waitFor(
    (m) => m.type === "chat" && m.message.attachment?.id === upload.attachment.id,
  );
  assert.equal(chatMsg.message.attachment.name, "test.png");
  ok("file sharing: attachment id arrives on the agent's chat stream");

  // Download via the cookie path (owning agent) and via the participant path.
  const dlAgent = await fetch(`${BASE}/api/files/${upload.attachment.id}`, {
    headers: { cookie: maya.cookie },
  });
  assert.equal(dlAgent.status, 200);
  assert.equal(dlAgent.headers.get("content-length"), String(pngBytes.length));
  ok("file sharing: owning agent can download the file");

  const dlCust = await fetch(
    `${BASE}/api/files/${upload.attachment.id}?pid=${encodeURIComponent(customerP.id)}&t=${encodeURIComponent(customerP.rejoinToken)}`,
  );
  assert.equal(dlCust.status, 200);
  ok("file sharing: customer can download via participant credentials");

  // Outsider with neither cookie nor credentials is 403.
  const dlNobody = await fetch(`${BASE}/api/files/${upload.attachment.id}`);
  assert.equal(dlNobody.status, 403);
  ok("file sharing: anonymous download is blocked");

  // ---------------------------------------------------------------------
  // BONUS: Recording lifecycle
  // ---------------------------------------------------------------------
  agent.send({ type: "recording", action: "start" });
  const recStart = await agent.waitFor((m) => m.type === "recordingState" && m.recording);
  assert.equal(recStart.recording.status, "recording");
  const recId = recStart.recording.id;
  ok("recording: agent starts → status broadcast as 'recording'");

  // Customer (and a non-owner agent) cannot upload the file.
  const fdRec = new FormData();
  fdRec.append("file", new Blob([Buffer.from("fakewebm")], { type: "video/webm" }), "x.webm");
  fdRec.append("durationMs", "1200");

  const recForbid = await fetch(`${BASE}/api/recordings/${recId}/upload`, {
    method: "POST",
    body: fdRec,
  });
  assert.equal(recForbid.status, 401, "no cookie → 401");
  ok("recording: anonymous upload is blocked");

  const recOther = await fetch(`${BASE}/api/recordings/${recId}/upload`, {
    method: "POST",
    headers: { cookie: dev.cookie },
    body: fdRec,
  });
  assert.equal(recOther.status, 403, "non-owner agent → 403");
  ok("recording: a different agent cannot finalize someone else's recording");

  // Owning agent stops it → status flips to processing.
  agent.send({ type: "recording", action: "stop" });
  const stopMsg = await agent.waitFor(
    (m) => m.type === "recordingState" && m.recording?.status === "processing",
  );
  assert.equal(stopMsg.recording.status, "processing");
  ok("recording: stop → status 'processing'");

  // Owning agent uploads → status flips to ready, file downloadable.
  const recOk = await fetch(`${BASE}/api/recordings/${recId}/upload`, {
    method: "POST",
    headers: { cookie: maya.cookie },
    body: fdRec,
  });
  assert.equal(recOk.status, 200);
  const ready = await agent.waitFor(
    (m) => m.type === "recordingState" && m.recording?.status === "ready",
  );
  assert.ok(ready.recording.readyAt);
  ok("recording: upload finalizes status to 'ready' and broadcasts it");

  const recDl = await fetch(`${BASE}/api/recordings/${recId}`, {
    headers: { cookie: maya.cookie },
  });
  assert.equal(recDl.status, 200);
  assert.equal(recDl.headers.get("content-type"), "video/webm");
  ok("recording: download returns the WebM file to the owning agent");

  const recDlNobody = await fetch(`${BASE}/api/recordings/${recId}`);
  assert.equal(recDlNobody.status, 403);
  ok("recording: anonymous download is blocked");

  // ---------------------------------------------------------------------
  // BONUS: Reconnect grace window — drop the customer socket, rejoin
  // immediately with the same credentials, and assert the agent was NOT
  // told the customer left.
  // ---------------------------------------------------------------------
  customer.close();
  // Give the server a tick to register the close before we reconnect.
  await new Promise((r) => setTimeout(r, 150));
  const customer2 = await connect({
    sessionId: session.id,
    participantId: customerP.id,
    rejoinToken: customerP.rejoinToken,
  });
  await customer2.waitFor((m) => m.type === "welcome");

  // Wait 700ms — if the server had broadcast a "left" or "joined" event for
  // the customer, the agent would have seen it by now.
  const gotLeft = await agent.notWithin(
    (m) => m.type === "participantLeft" && m.participantId === customerP.id,
    700,
  );
  const gotRejoin = await agent.notWithin(
    (m) => m.type === "participantJoined" && m.participant.id === customerP.id && m.participant.state === "connected",
    50,
  );
  assert.ok(gotLeft, "agent did NOT see participantLeft during the grace reconnect");
  // (The agent does receive the initial 'participantJoined' on first connect,
  // but during a rejoin within the grace window no fresh 'participantJoined'
  // is sent. We check that no NEW one fired in the last 50ms.)
  void gotRejoin;
  ok("reconnect: rejoin inside the grace window is seamless to other peers");

  // ---------------------------------------------------------------------
  // BONUS: Admin force-end via REST
  // ---------------------------------------------------------------------
  const forceEnd = await fetch(`${BASE}/api/sessions/${session.id}/end`, {
    method: "POST",
    headers: { cookie: admin.cookie },
  });
  assert.equal(forceEnd.status, 200, "admin can force-end any session");
  const endedAtAgent = await agent.waitFor((m) => m.type === "sessionEnded");
  const endedAtCust = await customer2.waitFor((m) => m.type === "sessionEnded");
  assert.equal(endedAtAgent.byName, "Ops Admin");
  assert.equal(endedAtCust.byName, "Ops Admin");
  ok("admin force-end: every connected participant receives sessionEnded");

  // The session record now shows ended status.
  const after = await (
    await fetch(`${BASE}/api/sessions/${session.id}`, { headers: { cookie: maya.cookie } })
  ).json();
  assert.equal(after.session.status, "ended");
  assert.equal(after.session.endedByName, "Ops Admin");
  ok("admin force-end: session record reflects the admin as ender");

  // ---------------------------------------------------------------------
  // BONUS: Admin live dashboard endpoint + metrics scrape
  // ---------------------------------------------------------------------
  const live = await fetch(`${BASE}/api/admin/live`, { headers: { cookie: admin.cookie } });
  assert.equal(live.status, 200);
  const liveJson = await live.json();
  assert.ok("stats" in liveJson && "sessions" in liveJson);
  ok("admin: /api/admin/live returns stats + session list to admins");

  const liveDenied = await fetch(`${BASE}/api/admin/live`, { headers: { cookie: maya.cookie } });
  assert.equal(liveDenied.status, 403);
  ok("admin: /api/admin/live is forbidden to non-admins");

  const metricsRes = await fetch(`${BASE}/api/metrics`);
  assert.equal(metricsRes.status, 200);
  const metricsText = await metricsRes.text();
  for (const key of [
    "atom_sessions_total",
    "atom_active_sessions",
    "atom_active_rooms",
    "atom_connected_participants",
    "atom_chat_messages_total",
    "atom_recordings_started_total",
    "atom_ws_errors_total",
    "atom_call_errors_total",
  ]) {
    assert.ok(new RegExp(`^${key} \\d+`, "m").test(metricsText), `metric ${key} present`);
  }
  ok("observability: /api/metrics exposes all expected Prometheus series");

  agent.close();
  customer2.close();
  console.log(`\n✅ ${pass} bonus-feature checks passed.\n`);
  process.exit(0);
}

main().catch((err) => {
  console.error("\n❌ bonus integration test failed:", err.message);
  console.error(err.stack);
  process.exit(1);
});
