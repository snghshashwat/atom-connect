import crypto from "node:crypto";
import type { ChatMessage, DB, Participant, Session, SessionEvent, User } from "./types";

// Deterministic-ish seed. Tokens use random bytes so they are unguessable, but
// the users / demo history are fixed so judges always see the same starting state.

function id(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}
function token(): string {
  return crypto.randomBytes(18).toString("base64url");
}

export function buildSeed(): DB {
  const users: User[] = [
    {
      id: "user_admin",
      name: "Ops Admin",
      email: "admin@atom.dev",
      password: "admin",
      role: "admin",
      color: "#7c5cff",
    },
    {
      id: "user_maya",
      name: "Maya Reyes",
      email: "maya@atom.dev",
      password: "agent",
      role: "agent",
      color: "#22b8cf",
    },
    {
      id: "user_dev",
      name: "Dev Sharma",
      email: "dev@atom.dev",
      password: "agent",
      role: "agent",
      color: "#51cf66",
    },
  ];

  // One completed session so the dashboard, history and admin views show real
  // data on first boot (with a chat transcript and an event log).
  const past = (minsAgo: number) =>
    new Date(Date.now() - minsAgo * 60_000).toISOString();

  const demoSession: Session = {
    id: "ses_demo01",
    title: "Router setup — Order #4821",
    agentId: "user_maya",
    agentName: "Maya Reyes",
    customerLabel: "Karthik N.",
    inviteToken: token(),
    status: "ended",
    createdAt: past(95),
    startedAt: past(92),
    endedAt: past(74),
    endedByName: "Maya Reyes",
  };

  // Pre-populated upcoming session so judges can try the "send invite by email
  // / WhatsApp" flow without typing contact details first.
  const demoUpcoming: Session = {
    id: "ses_demo_shashwat",
    title: "Onboarding walkthrough — Shashwat Singh",
    agentId: "user_maya",
    agentName: "Maya Reyes",
    customerLabel: "Shashwat Singh",
    customerEmail: "shashusingh27@gmail.com",
    // Placeholder demo number — replace with a real one to actually test the
    // WhatsApp deep-link in the dashboard. Format is E.164 (+<country><digits>).
    customerPhone: "+91XXXXXXXXXX",
    inviteToken: token(),
    status: "scheduled",
    createdAt: past(5),
  };

  const agentP: Participant = {
    id: "par_demo_agent",
    sessionId: demoSession.id,
    role: "agent",
    name: "Maya Reyes",
    userId: "user_maya",
    rejoinToken: token(),
    state: "left",
    joinedAt: past(92),
    leftAt: past(74),
    micOn: true,
    camOn: true,
  };
  const customerP: Participant = {
    id: "par_demo_cust",
    sessionId: demoSession.id,
    role: "customer",
    name: "Karthik N.",
    rejoinToken: token(),
    state: "left",
    joinedAt: past(90),
    leftAt: past(75),
    micOn: true,
    camOn: true,
  };

  const ev = (
    type: SessionEvent["type"],
    minsAgo: number,
    detail: string,
    actor?: Participant,
  ): SessionEvent => ({
    id: id("evt"),
    sessionId: demoSession.id,
    type,
    ts: past(minsAgo),
    actorId: actor?.id,
    actorName: actor?.name,
    actorRole: actor?.role,
    detail,
  });

  const events: SessionEvent[] = [
    ev("session-created", 95, "Session created by Maya Reyes"),
    ev("joined", 92, "Maya Reyes joined as agent", agentP),
    ev("joined", 90, "Karthik N. joined as customer", customerP),
    ev("chat", 88, "Maya Reyes sent a message", agentP),
    ev("chat", 87, "Karthik N. sent a message", customerP),
    ev("left", 75, "Karthik N. left", customerP),
    ev("left", 74, "Maya Reyes left", agentP),
    ev("session-ended", 74, "Session ended by Maya Reyes"),
  ];

  const msg = (
    fromP: Participant,
    text: string,
    minsAgo: number,
  ): ChatMessage => ({
    id: id("msg"),
    sessionId: demoSession.id,
    fromId: fromP.id,
    fromName: fromP.name,
    fromRole: fromP.role,
    text,
    ts: past(minsAgo),
  });

  const messages: ChatMessage[] = [
    msg(agentP, "Hi Karthik! I can see your router. Can you flip it so I see the back ports?", 88),
    msg(customerP, "Sure, one sec — like this?", 87),
    msg(agentP, "Perfect. The blue cable should go into the WAN port, not LAN 1.", 86),
    msg(customerP, "Got it, moved it over. Lights are green now 🎉", 80),
    msg(agentP, "That's it — you're online. I'll email a summary. Thanks!", 76),
  ];

  return {
    users,
    sessions: [demoUpcoming, demoSession],
    participants: [agentP, customerP],
    events,
    messages,
    attachments: [],
    recordings: [],
  };
}
