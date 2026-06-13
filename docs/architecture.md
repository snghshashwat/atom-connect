# Atom Connect Architecture

## System Overview

Atom Connect is a single-process Node application for the hackathon demo:

```mermaid
flowchart LR
  A["Agent browser"] -->|HTTPS / REST| N["Next.js App Router"]
  C["Customer browser"] -->|HTTPS / REST| N
  A -->|WebSocket signaling| W["Custom Node server /ws"]
  C -->|WebSocket signaling| W
  A -->|WebRTC send transport| S["mediasoup SFU"]
  C -->|WebRTC send transport| S
  S -->|WebRTC receive transport| A
  S -->|WebRTC receive transport| C
  N --> D["JSON store: sessions, participants, events, chat"]
  N --> B["Blob store: files and recordings"]
  W --> D
```

The custom server in `server/index.ts` owns three responsibilities:

- Serving the Next.js app and route handlers.
- Handling `/ws` WebSocket upgrades for signaling.
- Initializing the mediasoup worker/router through `lib/rtc/hub.ts`.

This keeps the demo compact while still enforcing the required media rule: video
and audio are routed through the server, not directly peer-to-peer.

## Main Modules

| Path | Responsibility |
| --- | --- |
| `server/index.ts` | Custom Node HTTP server, Next request handler, WebSocket upgrade handling, mediasoup bootstrap |
| `lib/rtc/hub.ts` | SFU room state, mediasoup transports/producers/consumers, signaling protocol handling |
| `lib/rtc/client.ts` | Browser-side WebRTC client, reconnect, producer/consumer orchestration |
| `lib/rtc/protocol.ts` | Shared WebSocket message types |
| `lib/sessions.ts` | Domain service for sessions, participants, chat, files, recordings, access checks |
| `lib/store.ts` | JSON persistence with in-memory fallback |
| `lib/blob.ts` | Upload/recording blob storage |
| `app/api/*` | REST endpoints for auth, sessions, joining, files, recordings, admin, and metrics |
| `app/room/[id]/*` | Agent/customer in-call experience |
| `app/dashboard/*` | Agent dashboard and session history |
| `app/admin/*` | Admin operations dashboard |

## Session Lifecycle

1. Agent signs in with an httpOnly `atom_session` cookie.
2. Agent creates a session through `POST /api/sessions`.
3. Server creates an invite token and persists the session.
4. Customer opens `/join/[token]`; the token is validated before they join.
5. `POST /api/rooms/join` mints a participant and a private rejoin token.
6. Browser opens `/ws` and sends `hello` with `sessionId`, `participantId`, and
   `rejoinToken`.
7. The hub validates credentials, creates mediasoup transports, and broadcasts
   presence.
8. Browser publishes camera/microphone tracks to the SFU; the opposite browser
   consumes those tracks from the SFU.
9. Chat, file events, media state, and recording status are broadcast over the
   WebSocket and persisted.
10. The owning agent or an admin ends the session, closing sockets/transports and
    marking participants left.

## Security Model

- Agents/admins authenticate with an httpOnly cookie.
- Customers authenticate with an invite token for join and a participant rejoin
  token after joining.
- Customers cannot create sessions, start/stop recording, or end sessions.
- Admins can inspect and force-end sessions.
- File and recording downloads validate session access before returning bytes.
- Uploads use file size caps, MIME allow-lists, and safe generated storage
  names.
- Basic hardening headers are set in `next.config.ts`.

## Persistence

For the hackathon demo, persistence is intentionally simple:

- `data/db.json` stores users, sessions, participants, events, messages,
  attachments, and recording metadata.
- `data/uploads` stores shared chat files.
- `data/recordings` stores finalized WebM recordings.

If the filesystem is read-only, the app falls back to in-memory state so the
demo still works end to end. For production, replace `lib/store.ts` with a real
database and object storage.

## Observability

`GET /api/metrics` exposes Prometheus-compatible counters/gauges for:

- Active sessions.
- Active SFU rooms.
- Connected participants.
- WebSocket errors.
- Call errors.
- Messages sent.
- Recordings started.

Set `METRICS_TOKEN` to protect the endpoint with bearer-token auth.

## Deployment Shape

mediasoup needs a long-lived Node process and reachable RTC ports. Recommended
deployment targets are container/VM platforms such as Fly.io, Railway, Render,
EC2, or a VPS. Set:

- `MEDIASOUP_ANNOUNCED_IP` to the public IP or hostname browsers can reach.
- `MEDIASOUP_MIN_PORT` and `MEDIASOUP_MAX_PORT` to a range opened on the host.
- `PORT` to the platform-provided HTTP port.

Vercel serverless is not suitable for this single-process SFU deployment.
