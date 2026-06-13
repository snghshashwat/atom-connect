import { getHub } from "@/lib/rtc/hub";
import { getDB } from "@/lib/store";

export const dynamic = "force-dynamic";

// Prometheus text exposition format — scrapeable by standard monitoring tools.
// Optionally gated by METRICS_TOKEN (Authorization: Bearer <token>).
export async function GET(req: Request) {
  const token = process.env.METRICS_TOKEN;
  if (token) {
    const auth = req.headers.get("authorization") || "";
    if (auth !== `Bearer ${token}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const hub = getHub();
  const stats = hub.liveStats();
  const db = getDB();
  const liveSessions = db.sessions.filter((s) => s.status === "live").length;

  const lines = [
    "# HELP atom_sessions_total Total sessions ever created.",
    "# TYPE atom_sessions_total counter",
    `atom_sessions_total ${db.sessions.length}`,
    "# HELP atom_active_sessions Sessions currently live.",
    "# TYPE atom_active_sessions gauge",
    `atom_active_sessions ${liveSessions}`,
    "# HELP atom_active_rooms Media rooms with an allocated router.",
    "# TYPE atom_active_rooms gauge",
    `atom_active_rooms ${stats.activeRooms}`,
    "# HELP atom_connected_participants Participants with an open signaling socket.",
    "# TYPE atom_connected_participants gauge",
    `atom_connected_participants ${stats.connectedParticipants}`,
    "# HELP atom_chat_messages_total Chat messages relayed this process lifetime.",
    "# TYPE atom_chat_messages_total counter",
    `atom_chat_messages_total ${stats.messagesTotal}`,
    "# HELP atom_recordings_started_total Recordings started this process lifetime.",
    "# TYPE atom_recordings_started_total counter",
    `atom_recordings_started_total ${stats.recordingsTotal}`,
    "# HELP atom_ws_errors_total WebSocket errors.",
    "# TYPE atom_ws_errors_total counter",
    `atom_ws_errors_total ${stats.wsErrors}`,
    "# HELP atom_call_errors_total Signaling / call handling errors.",
    "# TYPE atom_call_errors_total counter",
    `atom_call_errors_total ${stats.callErrors}`,
  ];

  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" },
  });
}
