// End-to-end signaling integration test against a running server.
//
//   1. Start the app:  npm run dev   (in another terminal)
//   2. Run this test:  node tests/integration-ws.mjs
//
// Exercises the WebSocket control plane: join, presence broadcast, in-call chat
// (real-time + persistence), role enforcement, and clean session teardown.
// (Media transport itself is verified in the browser — see README.)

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
        waitFor: (pred, ms = 4000) =>
          new Promise((res, rej) => {
            const hit = inbox.find(pred);
            if (hit) return res(hit);
            const w = { pred, resolve: res };
            waiters.push(w);
            setTimeout(() => rej(new Error("timeout waiting for message")), ms);
          }),
        close: () => ws.close(),
      });
    });
  });
}

async function main() {
  // --- REST setup --------------------------------------------------------
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maya@atom.dev", password: "agent" }),
  });
  assert.equal(login.status, 200, "agent login");
  const cookie = login.headers.get("set-cookie").split(";")[0];
  ok("agent signs in");

  const created = await (
    await fetch(`${BASE}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ title: "Integration session", customerLabel: "Bot" }),
    })
  ).json();
  const sessionId = created.session.id;
  const inviteToken = created.session.inviteToken;
  ok(`session created (${sessionId})`);

  const agentJoin = await (
    await fetch(`${BASE}/api/rooms/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ sessionId }),
    })
  ).json();
  const customerJoin = await (
    await fetch(`${BASE}/api/rooms/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteToken, name: "Bot Customer" }),
    })
  ).json();
  assert.equal(agentJoin.you.role, "agent");
  assert.equal(customerJoin.you.role, "customer");
  ok("agent + customer minted participants");

  // --- WS: agent connects first -----------------------------------------
  const agent = await connect({
    sessionId,
    participantId: agentJoin.you.id,
    rejoinToken: agentJoin.you.rejoinToken,
  });
  const agentWelcome = await agent.waitFor((m) => m.type === "welcome");
  assert.ok(agentWelcome.routerRtpCapabilities, "welcome carries router RTP capabilities");
  ok("agent receives welcome with router capabilities");

  // Customer connects → agent should be notified.
  const customer = await connect({
    sessionId,
    participantId: customerJoin.you.id,
    rejoinToken: customerJoin.you.rejoinToken,
  });
  await customer.waitFor((m) => m.type === "welcome");
  const joinNotice = await agent.waitFor(
    (m) => m.type === "participantJoined" && m.participant.id === customerJoin.you.id,
  );
  assert.ok(joinNotice, "agent notified of customer join");
  ok("presence: agent notified when customer joins");

  // --- Invalid credentials are rejected ---------------------------------
  const imposter = await connect({
    sessionId,
    participantId: customerJoin.you.id,
    rejoinToken: "totally-wrong-token",
  });
  const rej = await imposter.waitFor((m) => m.type === "error");
  assert.equal(rej.code, "unauthorized", "bad rejoin token rejected");
  ok("security: invalid participant credentials rejected");

  // --- Chat round-trip + persistence ------------------------------------
  customer.send({ type: "chat", text: "Hello from the customer" });
  const chatAtAgent = await agent.waitFor(
    (m) => m.type === "chat" && m.message.text === "Hello from the customer",
  );
  assert.equal(chatAtAgent.message.fromRole, "customer");
  ok("chat delivered in real time to the other participant");

  const detail = await (
    await fetch(`${BASE}/api/sessions/${sessionId}`, { headers: { cookie } })
  ).json();
  assert.ok(
    detail.session.messages.some((m) => m.text === "Hello from the customer"),
    "chat persisted to session record",
  );
  ok("chat persisted and retrievable after the fact");

  // --- Role enforcement on WS actions -----------------------------------
  customer.send({ type: "endSession" });
  const forbid = await customer.waitFor((m) => m.type === "error" && m.code === "forbidden");
  assert.ok(forbid, "customer cannot end the session");
  ok("RBAC: customer blocked from ending the session");

  customer.send({ type: "recording", action: "start" });
  const forbid2 = await customer.waitFor((m) => m.type === "error" && m.code === "forbidden");
  assert.ok(forbid2, "customer cannot start recording");
  ok("RBAC: customer blocked from recording");

  // --- Presence: mute broadcast -----------------------------------------
  customer.send({ type: "media", micOn: false });
  const upd = await agent.waitFor(
    (m) => m.type === "participantUpdated" && m.participant.id === customerJoin.you.id && m.participant.micOn === false,
  );
  assert.ok(upd, "mute state broadcast");
  ok("presence: mute state broadcast to others");

  // --- Agent ends the session → everyone is told ------------------------
  agent.send({ type: "endSession" });
  const endedC = await customer.waitFor((m) => m.type === "sessionEnded");
  assert.equal(endedC.byName, "Maya Reyes");
  ok("agent ends session; customer receives sessionEnded");

  const after = await (
    await fetch(`${BASE}/api/sessions/${sessionId}`, { headers: { cookie } })
  ).json();
  assert.equal(after.session.status, "ended", "session marked ended");
  assert.ok(
    after.session.participants.every((p) => p.state === "left"),
    "all participants marked left",
  );
  ok("session record shows ended + participants left");

  agent.close();
  customer.close();
  imposter.close();
  console.log(`\n✅ ${pass} signaling checks passed.\n`);
  process.exit(0);
}

main().catch((err) => {
  console.error("\n❌ integration test failed:", err.message);
  process.exit(1);
});
