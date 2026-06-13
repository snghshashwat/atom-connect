import * as mediasoup from "mediasoup";
import type { types as M } from "mediasoup";
import type { RawData, WebSocket } from "ws";
import * as svc from "../sessions";
import type { Participant, Session } from "../types";
import {
  RECONNECT_GRACE_MS,
  type ClientMessage,
  type ProducerInfo,
  type PublicMessage,
  type PublicParticipant,
  type PublicRecording,
  type PublicSession,
  type ServerMessage,
} from "./protocol";

// ---------------------------------------------------------------------------
// SFU Hub — owns the mediasoup worker/router and every live WebSocket. ALL
// media is relayed through this server (a Selective Forwarding Unit): each peer
// has one send transport (its camera+mic → server) and one recv transport
// (server → that peer). There are no peer-to-peer connections.
//
// The hub is a single instance anchored on globalThis so the custom server and
// the Next.js route handlers (bundled separately, same process) share it.
// ---------------------------------------------------------------------------

const config = {
  listenIp: process.env.MEDIASOUP_LISTEN_IP || "0.0.0.0",
  announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP || "127.0.0.1",
  minPort: Number(process.env.MEDIASOUP_MIN_PORT || 40000),
  maxPort: Number(process.env.MEDIASOUP_MAX_PORT || 40100),
};

const mediaCodecs: M.RouterRtpCodecCapability[] = [
  { kind: "audio", mimeType: "audio/opus", clockRate: 48000, channels: 2 },
  {
    kind: "video",
    mimeType: "video/VP8",
    clockRate: 90000,
    parameters: { "x-google-start-bitrate": 1000 },
  },
  {
    kind: "video",
    mimeType: "video/H264",
    clockRate: 90000,
    parameters: {
      "packetization-mode": 1,
      "profile-level-id": "42e01f",
      "level-asymmetry-allowed": 1,
      "x-google-start-bitrate": 1000,
    },
  },
];

interface Peer {
  participantId: string;
  sessionId: string;
  role: PublicParticipant["role"];
  ws: WebSocket | null;
  isAlive: boolean;
  sendTransport?: M.WebRtcTransport;
  recvTransport?: M.WebRtcTransport;
  producers: Map<string, M.Producer>;
  consumers: Map<string, M.Consumer>;
  graceTimer?: NodeJS.Timeout;
}

interface Room {
  sessionId: string;
  router: M.Router;
  peers: Map<string, Peer>;
}

class Hub {
  private worker: M.Worker | null = null;
  private workerPromise: Promise<M.Worker> | null = null;
  private rooms = new Map<string, Room>();

  metrics = {
    wsErrors: 0,
    callErrors: 0,
    messagesTotal: 0,
    recordingsTotal: 0,
  };

  async init(): Promise<void> {
    await this.getWorker();
    // On boot, nobody is connected to this process. Any participant the DB
    // still believes is "connected" or "disconnected" is a zombie from a
    // previous process — usually a tab that was closed during a dev restart,
    // before the 20s grace timer could fire. Sweep them so the UI doesn't
    // render ghost tiles.
    this.reconcileStaleParticipants("boot");
  }

  /** Mark every participant the hub does not actually hold as "left". On
   *  boot, also end every "live" session the hub doesn't hold — those are
   *  zombies from a previous process whose state can never be reclaimed.
   */
  private reconcileStaleParticipants(reason: "boot" | "tick"): void {
    const participantHolders = new Set<string>();
    const sessionHolders = new Set<string>();
    for (const room of this.rooms.values()) {
      sessionHolders.add(room.sessionId);
      for (const peer of room.peers.values()) {
        // A peer with a live socket OR an active grace timer is genuinely
        // held by this process. Anything else is reclaimable.
        if (peer.ws || peer.graceTimer) participantHolders.add(peer.participantId);
      }
    }
    const swept = svc.sweepStaleParticipants(participantHolders);
    for (const p of swept) {
      svc.logEvent(
        p.sessionId,
        "left",
        `${p.name} marked left (${reason === "boot" ? "process restart" : "reconciliation"})`,
        { id: p.id, name: p.name, role: p.role },
      );
      const room = this.rooms.get(p.sessionId);
      if (room) {
        this.broadcast(room, { type: "participantLeft", participantId: p.id });
      }
    }

    if (reason === "boot") {
      // After participants are settled, end any session the DB still thinks
      // is "live" — without a process holding it, it can't actually be live.
      const ended = svc.endOrphanLiveSessions(sessionHolders);
      for (const s of ended) {
        svc.logEvent(s.id, "session-ended", "Session auto-ended on process restart");
      }
      if (swept.length > 0 || ended.length > 0) {
        console.log(
          `[hub] swept ${swept.length} stale participant(s) and ended ${ended.length} orphan session(s) on boot`,
        );
      }
    }
  }

  private async getWorker(): Promise<M.Worker> {
    if (this.worker) return this.worker;
    if (!this.workerPromise) {
      this.workerPromise = mediasoup
        .createWorker({
          logLevel: "warn",
          rtcMinPort: config.minPort,
          rtcMaxPort: config.maxPort,
        })
        .then((w) => {
          w.on("died", () => {
            console.error("[mediasoup] worker died — exiting so the host can restart");
            this.worker = null;
            this.workerPromise = null;
          });
          this.worker = w;
          console.log(`[mediasoup] worker ${w.pid} ready (ports ${config.minPort}-${config.maxPort})`);
          return w;
        });
    }
    return this.workerPromise;
  }

  private async getRoom(sessionId: string): Promise<Room> {
    let room = this.rooms.get(sessionId);
    if (!room) {
      const worker = await this.getWorker();
      const router = await worker.createRouter({ mediaCodecs });
      room = { sessionId, router, peers: new Map() };
      this.rooms.set(sessionId, room);
    }
    return room;
  }

  // --- Public stats (for /api/metrics & admin dashboard) -------------------
  liveStats() {
    let participants = 0;
    for (const room of this.rooms.values()) {
      for (const peer of room.peers.values()) {
        if (peer.ws) participants++;
      }
    }
    return {
      activeRooms: this.rooms.size,
      connectedParticipants: participants,
      ...this.metrics,
    };
  }

  // --- Connection handling -------------------------------------------------
  handleConnection(ws: WebSocket): void {
    ws.on("message", (raw) => this.onMessage(ws, raw).catch((err) => this.onError(ws, err)));
    ws.on("pong", () => {
      const peer = (ws as WsWithPeer).__peer;
      if (peer) peer.isAlive = true;
    });
    ws.on("close", () => this.onClose(ws));
    ws.on("error", () => {
      this.metrics.wsErrors++;
    });
  }

  private onError(ws: WebSocket, err: unknown): void {
    this.metrics.callErrors++;
    console.error("[hub] message error:", err);
    this.send(ws, { type: "error", code: "internal", message: "Server error" });
  }

  private async onMessage(ws: WebSocket, raw: RawData): Promise<void> {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return this.send(ws, { type: "error", code: "bad_json", message: "Invalid message" });
    }

    if (msg.type === "hello") return this.onHello(ws, msg);

    const peer = (ws as WsWithPeer).__peer;
    if (!peer) {
      return this.send(ws, { type: "error", code: "not_authenticated", message: "Send hello first", fatal: true });
    }
    const room = this.rooms.get(peer.sessionId);
    if (!room) return;

    switch (msg.type) {
      case "createTransport":
        return this.onCreateTransport(peer, room, msg);
      case "connectTransport":
        return this.onConnectTransport(peer, msg);
      case "produce":
        return this.onProduce(peer, room, msg);
      case "closeProducer":
        return this.onCloseProducer(peer, msg.producerId);
      case "consume":
        return this.onConsume(peer, room, msg);
      case "resumeConsumer":
        return this.onResumeConsumer(peer, msg);
      case "media":
        return this.onMedia(peer, msg);
      case "chat":
        return this.onChat(peer, msg);
      case "recording":
        return this.onRecording(peer, msg);
      case "endSession":
        return this.onEndSession(peer);
      case "leave":
        return this.onLeave(peer);
      case "ping":
        return this.send(ws, { type: "pong" });
    }
  }

  private async onHello(
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "hello" }>,
  ): Promise<void> {
    const session = svc.getSession(msg.sessionId);
    if (!session) {
      return this.send(ws, { type: "error", code: "no_session", message: "Session not found", fatal: true });
    }
    if (session.status === "ended") {
      return this.send(ws, { type: "error", code: "session_ended", message: "This session has ended", fatal: true });
    }
    const participant = svc.authorizeParticipant(msg.sessionId, msg.participantId, msg.rejoinToken);
    if (!participant) {
      return this.send(ws, { type: "error", code: "unauthorized", message: "Invalid participant credentials", fatal: true });
    }

    const room = await this.getRoom(msg.sessionId);
    const existing = room.peers.get(participant.id);

    if (existing) {
      // Reconnect within the grace window: swap the socket, tear down the old
      // transports (the client rebuilds), and DON'T notify other participants.
      if (existing.graceTimer) clearTimeout(existing.graceTimer);
      existing.graceTimer = undefined;
      if (existing.ws && existing.ws !== ws) {
        try {
          existing.ws.close(4000, "replaced");
        } catch {
          /* ignore */
        }
      }
      this.closeTransports(existing);
      existing.ws = ws;
      existing.isAlive = true;
      (ws as WsWithPeer).__peer = existing;
      svc.setParticipantState(participant.id, "connected");
      svc.logEvent(session.id, "reconnected", `${participant.name} reconnected`, this.actor(participant));
      this.sendWelcome(existing, room, session, participant);
      // Other peers were never told of the drop; nothing to broadcast.
      return;
    }

    // First connection for this participant.
    const peer: Peer = {
      participantId: participant.id,
      sessionId: session.id,
      role: participant.role,
      ws,
      isAlive: true,
      producers: new Map(),
      consumers: new Map(),
    };
    room.peers.set(participant.id, peer);
    (ws as WsWithPeer).__peer = peer;

    svc.setParticipantState(participant.id, "connected");
    svc.markSessionLive(session.id);
    svc.logEvent(session.id, "joined", `${participant.name} joined as ${participant.role}`, this.actor(participant));

    this.sendWelcome(peer, room, session, participant);
    this.broadcast(room, { type: "participantJoined", participant: this.publicParticipant(participant) }, participant.id);
  }

  private sendWelcome(peer: Peer, room: Room, session: Session, me: Participant): void {
    const producers: ProducerInfo[] = [];
    for (const other of room.peers.values()) {
      if (other.participantId === peer.participantId) continue;
      for (const producer of other.producers.values()) {
        producers.push({
          producerId: producer.id,
          participantId: other.participantId,
          kind: producer.kind as "audio" | "video",
        });
      }
    }
    const rec = session.recordingId ? svc.getRecording(session.recordingId) : undefined;
    this.send(peer.ws, {
      type: "welcome",
      you: this.publicParticipant(me),
      session: this.publicSession(session),
      participants: svc
        .activeParticipants(session.id)
        .map((p) => this.publicParticipant(p)),
      producers,
      routerRtpCapabilities: room.router.rtpCapabilities as unknown as Record<string, unknown>,
      recording: rec ? this.publicRecording(rec) : null,
      messages: svc.listMessages(session.id).slice(-100).map((m) => this.publicMessage(m)),
    });
  }

  // --- mediasoup signaling -------------------------------------------------
  private async onCreateTransport(
    peer: Peer,
    room: Room,
    msg: Extract<ClientMessage, { type: "createTransport" }>,
  ): Promise<void> {
    const transport = await room.router.createWebRtcTransport({
      listenInfos: [
        { protocol: "udp", ip: config.listenIp, announcedAddress: config.announcedIp },
        { protocol: "tcp", ip: config.listenIp, announcedAddress: config.announcedIp },
      ],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate: 1_000_000,
    });
    if (msg.direction === "send") peer.sendTransport = transport;
    else peer.recvTransport = transport;

    this.send(peer.ws, {
      type: "transportCreated",
      rid: msg.rid,
      direction: msg.direction,
      id: transport.id,
      iceParameters: transport.iceParameters as unknown as Record<string, unknown>,
      iceCandidates: transport.iceCandidates as unknown as Record<string, unknown>,
      dtlsParameters: transport.dtlsParameters as unknown as Record<string, unknown>,
    });
  }

  private async onConnectTransport(
    peer: Peer,
    msg: Extract<ClientMessage, { type: "connectTransport" }>,
  ): Promise<void> {
    const transport = this.transportById(peer, msg.transportId);
    if (!transport) return this.send(peer.ws, { type: "error", code: "no_transport", message: "Unknown transport", rid: msg.rid });
    await transport.connect({ dtlsParameters: msg.dtlsParameters as unknown as M.DtlsParameters });
    this.send(peer.ws, { type: "transportConnected", rid: msg.rid });
  }

  private async onProduce(
    peer: Peer,
    room: Room,
    msg: Extract<ClientMessage, { type: "produce" }>,
  ): Promise<void> {
    if (!peer.sendTransport || peer.sendTransport.id !== msg.transportId) {
      return this.send(peer.ws, { type: "error", code: "no_send_transport", message: "Send transport missing", rid: msg.rid });
    }
    const producer = await peer.sendTransport.produce({
      kind: msg.kind,
      rtpParameters: msg.rtpParameters as unknown as M.RtpParameters,
      appData: { participantId: peer.participantId },
    });
    peer.producers.set(producer.id, producer);
    producer.on("transportclose", () => {
      peer.producers.delete(producer.id);
    });
    this.send(peer.ws, { type: "produced", rid: msg.rid, id: producer.id });
    this.broadcast(
      room,
      { type: "newProducer", producerId: producer.id, participantId: peer.participantId, kind: msg.kind },
      peer.participantId,
    );
  }

  private onCloseProducer(peer: Peer, producerId: string): void {
    const producer = peer.producers.get(producerId);
    if (!producer) return;
    producer.close();
    peer.producers.delete(producerId);
    const room = this.rooms.get(peer.sessionId);
    if (room) {
      this.broadcast(room, { type: "producerClosed", producerId, participantId: peer.participantId }, peer.participantId);
    }
  }

  private async onConsume(
    peer: Peer,
    room: Room,
    msg: Extract<ClientMessage, { type: "consume" }>,
  ): Promise<void> {
    if (!peer.recvTransport || peer.recvTransport.id !== msg.transportId) {
      return this.send(peer.ws, { type: "error", code: "no_recv_transport", message: "Recv transport missing", rid: msg.rid });
    }
    const rtpCapabilities = msg.rtpCapabilities as unknown as M.RtpCapabilities;
    if (!room.router.canConsume({ producerId: msg.producerId, rtpCapabilities })) {
      return this.send(peer.ws, { type: "error", code: "cannot_consume", message: "Cannot consume producer", rid: msg.rid });
    }
    // Find the owner participant of this producer.
    let ownerId = "";
    for (const other of room.peers.values()) {
      if (other.producers.has(msg.producerId)) ownerId = other.participantId;
    }
    const consumer = await peer.recvTransport.consume({
      producerId: msg.producerId,
      rtpCapabilities,
      paused: true,
    });
    peer.consumers.set(consumer.id, consumer);
    consumer.on("transportclose", () => peer.consumers.delete(consumer.id));
    consumer.on("producerclose", () => {
      peer.consumers.delete(consumer.id);
      this.send(peer.ws, { type: "producerClosed", producerId: msg.producerId, participantId: ownerId });
    });
    this.send(peer.ws, {
      type: "consumed",
      rid: msg.rid,
      id: consumer.id,
      producerId: msg.producerId,
      participantId: ownerId,
      kind: consumer.kind as "audio" | "video",
      rtpParameters: consumer.rtpParameters as unknown as Record<string, unknown>,
    });
  }

  private async onResumeConsumer(
    peer: Peer,
    msg: Extract<ClientMessage, { type: "resumeConsumer" }>,
  ): Promise<void> {
    const consumer = peer.consumers.get(msg.consumerId);
    if (consumer) await consumer.resume();
    this.send(peer.ws, { type: "consumerResumed", rid: msg.rid });
  }

  // --- Presence / chat / recording / lifecycle ----------------------------
  private onMedia(peer: Peer, msg: Extract<ClientMessage, { type: "media" }>): void {
    const updated = svc.setMedia(peer.participantId, { micOn: msg.micOn, camOn: msg.camOn });
    if (!updated) return;
    const room = this.rooms.get(peer.sessionId);
    if (room) {
      this.broadcast(room, { type: "participantUpdated", participant: this.publicParticipant(updated) });
    }
  }

  private onChat(peer: Peer, msg: Extract<ClientMessage, { type: "chat" }>): void {
    const text = (msg.text || "").toString().slice(0, 2000).trim();
    if (!text && !msg.attachmentId) return;
    const participant = svc.getParticipant(peer.participantId);
    if (!participant) return;
    let attachment;
    if (msg.attachmentId) {
      const att = svc.getAttachment(msg.attachmentId);
      if (att && att.sessionId === peer.sessionId) attachment = att;
    }
    const message = svc.addMessage({
      sessionId: peer.sessionId,
      from: this.actor(participant),
      text,
      attachmentId: attachment?.id,
    });
    this.metrics.messagesTotal++;
    svc.logEvent(
      peer.sessionId,
      attachment ? "file-shared" : "chat",
      attachment ? `${participant.name} shared ${attachment.name}` : `${participant.name} sent a message`,
      this.actor(participant),
    );
    const room = this.rooms.get(peer.sessionId);
    if (room) this.broadcast(room, { type: "chat", message: this.publicMessage(message) });
  }

  private onRecording(peer: Peer, msg: Extract<ClientMessage, { type: "recording" }>): void {
    if (peer.role === "customer") {
      return this.send(peer.ws, { type: "error", code: "forbidden", message: "Only the agent can control recording" });
    }
    const participant = svc.getParticipant(peer.participantId);
    if (!participant) return;
    const room = this.rooms.get(peer.sessionId);
    if (msg.action === "start") {
      const rec = svc.startRecording(peer.sessionId, this.actor(participant));
      this.metrics.recordingsTotal++;
      svc.logEvent(peer.sessionId, "recording-started", `${participant.name} started recording`, this.actor(participant));
      if (room) this.broadcast(room, { type: "recordingState", recording: this.publicRecording(rec) });
    } else {
      const session = svc.getSession(peer.sessionId);
      const recId = session?.recordingId;
      if (!recId) return;
      const rec = svc.stopRecording(recId);
      svc.logEvent(peer.sessionId, "recording-stopped", `${participant.name} stopped recording`, this.actor(participant));
      if (room && rec) this.broadcast(room, { type: "recordingState", recording: this.publicRecording(rec) });
    }
  }

  private onEndSession(peer: Peer): void {
    if (peer.role === "customer") {
      return this.send(peer.ws, { type: "error", code: "forbidden", message: "Only the agent can end the session" });
    }
    const participant = svc.getParticipant(peer.participantId);
    this.endSession(peer.sessionId, participant?.name || "Agent");
  }

  /** Public: used by the WS layer and by the admin "force end" REST route. */
  endSession(sessionId: string, byName: string): void {
    const session = svc.getSession(sessionId);
    if (!session) return;
    svc.endSession(sessionId, byName);
    const room = this.rooms.get(sessionId);
    if (!room) return;
    this.broadcast(room, { type: "sessionEnded", byName });
    for (const peer of [...room.peers.values()]) {
      if (peer.graceTimer) clearTimeout(peer.graceTimer);
      this.closeTransports(peer);
      // Detach before closing so the resulting "close" event is ignored by
      // onClose (otherwise it would resurrect the participant into a grace window).
      const ws = peer.ws;
      peer.ws = null;
      if (ws) {
        try {
          ws.close(4001, "session-ended");
        } catch {
          /* ignore */
        }
      }
    }
    room.peers.clear();
    room.router.close();
    this.rooms.delete(sessionId);
  }

  private onLeave(peer: Peer): void {
    const participant = svc.getParticipant(peer.participantId);
    svc.setParticipantState(peer.participantId, "left");
    if (participant) {
      svc.logEvent(peer.sessionId, "left", `${participant.name} left`, this.actor(participant));
    }
    this.removePeer(peer, true);
  }

  private onClose(ws: WebSocket): void {
    const peer = (ws as WsWithPeer).__peer;
    if (!peer || peer.ws !== ws) return;
    peer.ws = null;
    // If the participant already left (graceful leave or the session ended),
    // don't resurrect them into a grace window — just finalize.
    const participant = svc.getParticipant(peer.participantId);
    if (!participant || participant.state === "left") {
      this.removePeer(peer, false);
      return;
    }
    // Hold the participant's slot for the grace window. Do NOT notify other
    // participants — if they reconnect in time it is fully seamless.
    svc.setParticipantState(peer.participantId, "disconnected");
    if (peer.graceTimer) clearTimeout(peer.graceTimer);
    peer.graceTimer = setTimeout(() => {
      const participant = svc.getParticipant(peer.participantId);
      svc.setParticipantState(peer.participantId, "left");
      if (participant) {
        svc.logEvent(peer.sessionId, "left", `${participant.name} left (timed out)`, this.actor(participant));
      }
      this.removePeer(peer, true);
    }, RECONNECT_GRACE_MS);
  }

  private removePeer(peer: Peer, notify: boolean): void {
    if (peer.graceTimer) clearTimeout(peer.graceTimer);
    this.closeTransports(peer);
    const room = this.rooms.get(peer.sessionId);
    if (room) {
      room.peers.delete(peer.participantId);
      if (notify) this.broadcast(room, { type: "participantLeft", participantId: peer.participantId });
      if (room.peers.size === 0 && svc.getSession(peer.sessionId)?.status === "ended") {
        room.router.close();
        this.rooms.delete(peer.sessionId);
      }
    }
  }

  private closeTransports(peer: Peer): void {
    for (const c of peer.consumers.values()) {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    }
    peer.consumers.clear();
    for (const p of peer.producers.values()) {
      try {
        p.close();
      } catch {
        /* ignore */
      }
    }
    peer.producers.clear();
    try {
      peer.sendTransport?.close();
    } catch {
      /* ignore */
    }
    try {
      peer.recvTransport?.close();
    } catch {
      /* ignore */
    }
    peer.sendTransport = undefined;
    peer.recvTransport = undefined;
  }

  /** Called by the recording-upload REST route to push "ready" status live. */
  broadcastRecording(sessionId: string): void {
    const room = this.rooms.get(sessionId);
    if (!room) return;
    const session = svc.getSession(sessionId);
    const rec = session?.recordingId ? svc.getRecording(session.recordingId) : undefined;
    this.broadcast(room, { type: "recordingState", recording: rec ? this.publicRecording(rec) : null });
  }

  // --- Heartbeat -----------------------------------------------------------
  startHeartbeat(): NodeJS.Timeout {
    return setInterval(() => {
      for (const room of this.rooms.values()) {
        for (const peer of room.peers.values()) {
          const ws = peer.ws;
          if (!ws) continue;
          if (!peer.isAlive) {
            try {
              ws.terminate();
            } catch {
              /* ignore */
            }
            continue;
          }
          peer.isAlive = false;
          try {
            ws.ping();
          } catch {
            /* ignore */
          }
        }
      }
      // Belt-and-suspenders: every heartbeat, finalize any DB participant the
      // hub no longer holds. This is normally a no-op (onClose handles tab
      // close + grace expiry inline) but it ensures consistency if a grace
      // timer was ever lost or never armed.
      this.reconcileStaleParticipants("tick");
    }, 25_000);
  }

  // --- helpers -------------------------------------------------------------
  private transportById(peer: Peer, id: string): M.WebRtcTransport | undefined {
    if (peer.sendTransport?.id === id) return peer.sendTransport;
    if (peer.recvTransport?.id === id) return peer.recvTransport;
    return undefined;
  }

  private actor(p: Participant) {
    return { id: p.id, name: p.name, role: p.role };
  }

  private send(ws: WebSocket | null, msg: ServerMessage): void {
    if (!ws || ws.readyState !== ws.OPEN) return;
    ws.send(JSON.stringify(msg));
  }

  private broadcast(room: Room, msg: ServerMessage, exceptId?: string): void {
    for (const peer of room.peers.values()) {
      if (peer.participantId === exceptId) continue;
      this.send(peer.ws, msg);
    }
  }

  private publicParticipant(p: Participant): PublicParticipant {
    return { id: p.id, role: p.role, name: p.name, state: p.state, micOn: p.micOn, camOn: p.camOn };
  }
  private publicSession(s: NonNullable<ReturnType<typeof svc.getSession>>): PublicSession {
    return {
      id: s.id,
      title: s.title,
      status: s.status,
      agentName: s.agentName,
      customerLabel: s.customerLabel,
      startedAt: s.startedAt,
    };
  }
  private publicRecording(r: NonNullable<ReturnType<typeof svc.getRecording>>): PublicRecording {
    return {
      id: r.id,
      status: r.status,
      startedByName: r.startedByName,
      startedAt: r.startedAt,
      readyAt: r.readyAt,
      durationMs: r.durationMs,
    };
  }
  private publicMessage(m: ReturnType<typeof svc.addMessage>): PublicMessage {
    const att = m.attachmentId ? svc.getAttachment(m.attachmentId) : undefined;
    return {
      id: m.id,
      fromId: m.fromId,
      fromName: m.fromName,
      fromRole: m.fromRole,
      text: m.text,
      ts: m.ts,
      attachment: att ? { id: att.id, name: att.name, mime: att.mime, size: att.size } : undefined,
    };
  }
}

type WsWithPeer = WebSocket & { __peer?: Peer };

const g = globalThis as unknown as { __atomHub?: Hub };

export function getHub(): Hub {
  if (!g.__atomHub) g.__atomHub = new Hub();
  return g.__atomHub;
}

export type { Hub };
