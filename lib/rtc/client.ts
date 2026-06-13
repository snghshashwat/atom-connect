"use client";

import { Device, type types } from "mediasoup-client";
import type {
  ClientMessage,
  ProducerInfo,
  PublicMessage,
  PublicParticipant,
  PublicRecording,
  PublicSession,
  ServerMessage,
} from "./protocol";

export type ConnStatus = "connecting" | "connected" | "reconnecting" | "ended" | "error";

export interface RoomCallbacks {
  onSession?(session: PublicSession): void;
  onParticipants?(list: PublicParticipant[]): void;
  onRemoteTrack?(participantId: string, track: MediaStreamTrack, kind: "audio" | "video"): void;
  onRemoteTrackEnded?(participantId: string, kind: "audio" | "video"): void;
  onMessages?(list: PublicMessage[]): void;
  onMessage?(message: PublicMessage): void;
  onRecording?(recording: PublicRecording | null): void;
  onStatus?(status: ConnStatus): void;
  onError?(message: string): void;
  onSessionEnded?(byName: string): void;
}

export interface JoinParams {
  sessionId: string;
  participantId: string;
  rejoinToken: string;
  stream: MediaStream;
  micOn: boolean;
  camOn: boolean;
}

const MAX_RECONNECT = 6;

export class RoomClient {
  private ws: WebSocket | null = null;
  private device: Device | null = null;
  private sendTransport: types.Transport | null = null;
  private recvTransport: types.Transport | null = null;
  private audioProducer: types.Producer | null = null;
  private videoProducer: types.Producer | null = null;
  private consumers = new Map<string, { consumer: types.Consumer; participantId: string; producerId: string; kind: "audio" | "video" }>();
  private pending = new Map<string, { resolve: (m: ServerMessage) => void; reject: (e: Error) => void }>();
  private routerRtpCapabilities: types.RtpCapabilities | null = null;

  private closedByUser = false;
  private status: ConnStatus = "connecting";
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private ridSeq = 0;

  participants: PublicParticipant[] = [];
  micOn: boolean;
  camOn: boolean;

  constructor(
    private params: JoinParams,
    private cb: RoomCallbacks,
  ) {
    this.micOn = params.micOn;
    this.camOn = params.camOn;
  }

  get localStream(): MediaStream {
    return this.params.stream;
  }

  connect(): void {
    this.openWs();
  }

  // --- WebSocket lifecycle -------------------------------------------------
  private wsUrl(): string {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    return `${proto}://${location.host}/ws`;
  }

  private setStatus(s: ConnStatus): void {
    this.status = s;
    this.cb.onStatus?.(s);
  }

  private openWs(): void {
    this.setStatus(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.wsUrl());
    } catch {
      return this.scheduleReconnect();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.send({
        type: "hello",
        sessionId: this.params.sessionId,
        participantId: this.params.participantId,
        rejoinToken: this.params.rejoinToken,
      });
    };
    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(ev.data as string);
      } catch {
        return;
      }
      this.onMessage(msg).catch((err) => console.error("[room] handler error", err));
    };
    ws.onclose = (ev) => this.onClose(ev);
    ws.onerror = () => {
      /* close handler drives reconnect */
    };
  }

  private onClose(ev: CloseEvent): void {
    if (this.closedByUser || this.status === "ended") return;
    // 4001 = session ended, 4000 = replaced by another tab.
    if (ev.code === 4001) {
      this.setStatus("ended");
      this.teardownMedia();
      return;
    }
    if (ev.code === 4000) {
      this.setStatus("error");
      this.cb.onError?.("You joined this session in another tab.");
      this.teardownMedia();
      return;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.closedByUser) return;
    if (this.reconnectAttempts >= MAX_RECONNECT) {
      this.setStatus("error");
      this.cb.onError?.("Lost connection to the session.");
      return;
    }
    this.setStatus("reconnecting");
    const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 8000);
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => this.openWs(), delay);
  }

  // --- Message handling ----------------------------------------------------
  private async onMessage(msg: ServerMessage): Promise<void> {
    // Resolve any pending request/response by rid.
    if ("rid" in msg && msg.rid) {
      const p = this.pending.get(msg.rid);
      if (p) {
        this.pending.delete(msg.rid);
        if (msg.type === "error") p.reject(new Error(msg.message));
        else p.resolve(msg);
        return;
      }
    }

    switch (msg.type) {
      case "welcome":
        return this.onWelcome(msg);
      case "newProducer":
        return this.consumeProducer({ producerId: msg.producerId, participantId: msg.participantId, kind: msg.kind });
      case "producerClosed":
        return this.onProducerClosed(msg.producerId, msg.participantId);
      case "participantJoined":
        this.upsertParticipant(msg.participant);
        return;
      case "participantUpdated":
        this.upsertParticipant(msg.participant);
        return;
      case "participantLeft":
        return this.onParticipantLeft(msg.participantId);
      case "chat":
        this.cb.onMessage?.(msg.message);
        return;
      case "recordingState":
        this.cb.onRecording?.(msg.recording);
        return;
      case "sessionEnded":
        this.closedByUser = true;
        this.setStatus("ended");
        this.cb.onSessionEnded?.(msg.byName);
        this.teardownMedia();
        try {
          this.ws?.close();
        } catch {
          /* ignore */
        }
        return;
      case "error":
        if (msg.fatal) {
          this.closedByUser = true;
          this.setStatus("error");
          this.cb.onError?.(msg.message);
        } else {
          this.cb.onError?.(msg.message);
        }
        return;
    }
  }

  private async onWelcome(msg: Extract<ServerMessage, { type: "welcome" }>): Promise<void> {
    this.routerRtpCapabilities = msg.routerRtpCapabilities as unknown as types.RtpCapabilities;
    this.participants = msg.participants;
    this.cb.onSession?.(msg.session);
    this.cb.onParticipants?.(this.participants);
    this.cb.onMessages?.(msg.messages);
    this.cb.onRecording?.(msg.recording);

    // (Re)build the full media pipeline. On reconnect the server has dropped our
    // old transports, so we rebuild from scratch using the same local stream.
    await this.buildMedia(msg.producers);
    this.reconnectAttempts = 0;
    this.setStatus("connected");
  }

  // --- mediasoup pipeline --------------------------------------------------
  private async buildMedia(initialProducers: ProducerInfo[]): Promise<void> {
    this.teardownMedia();
    this.device = new Device();
    await this.device.load({ routerRtpCapabilities: this.routerRtpCapabilities! });

    await this.createSendTransport();
    await this.produceLocal();
    await this.createRecvTransport();

    for (const p of initialProducers) {
      await this.consumeProducer(p);
    }
  }

  private async createSendTransport(): Promise<void> {
    const reply = (await this.request("createTransport", { direction: "send" })) as Extract<
      ServerMessage,
      { type: "transportCreated" }
    >;
    const transport = this.device!.createSendTransport({
      id: reply.id,
      iceParameters: reply.iceParameters as unknown as types.IceParameters,
      iceCandidates: reply.iceCandidates as unknown as types.IceCandidate[],
      dtlsParameters: reply.dtlsParameters as unknown as types.DtlsParameters,
    });
    transport.on("connect", ({ dtlsParameters }, callback, errback) => {
      this.request("connectTransport", { transportId: transport.id, dtlsParameters })
        .then(() => callback())
        .catch(errback);
    });
    transport.on("produce", ({ kind, rtpParameters, appData }, callback, errback) => {
      this.request("produce", { transportId: transport.id, kind, rtpParameters, appData })
        .then((r) => callback({ id: (r as Extract<ServerMessage, { type: "produced" }>).id }))
        .catch(errback);
    });
    this.sendTransport = transport;
  }

  private async createRecvTransport(): Promise<void> {
    const reply = (await this.request("createTransport", { direction: "recv" })) as Extract<
      ServerMessage,
      { type: "transportCreated" }
    >;
    const transport = this.device!.createRecvTransport({
      id: reply.id,
      iceParameters: reply.iceParameters as unknown as types.IceParameters,
      iceCandidates: reply.iceCandidates as unknown as types.IceCandidate[],
      dtlsParameters: reply.dtlsParameters as unknown as types.DtlsParameters,
    });
    transport.on("connect", ({ dtlsParameters }, callback, errback) => {
      this.request("connectTransport", { transportId: transport.id, dtlsParameters })
        .then(() => callback())
        .catch(errback);
    });
    this.recvTransport = transport;
  }

  private async produceLocal(): Promise<void> {
    const audio = this.params.stream.getAudioTracks()[0];
    const video = this.params.stream.getVideoTracks()[0];
    if (audio && this.sendTransport) {
      this.audioProducer = await this.sendTransport.produce({ track: audio });
      if (!this.micOn) await this.audioProducer.pause();
    }
    if (video && this.sendTransport) {
      this.videoProducer = await this.sendTransport.produce({
        track: video,
        encodings: [{ maxBitrate: 900_000 }],
        codecOptions: { videoGoogleStartBitrate: 1000 },
      });
      if (!this.camOn) await this.videoProducer.pause();
    }
  }

  private async consumeProducer(info: ProducerInfo): Promise<void> {
    if (info.participantId === this.params.participantId) return;
    if (!this.recvTransport || !this.device) return;
    try {
      const reply = (await this.request("consume", {
        transportId: this.recvTransport.id,
        producerId: info.producerId,
        rtpCapabilities: this.device.rtpCapabilities,
      })) as Extract<ServerMessage, { type: "consumed" }>;

      const consumer = await this.recvTransport.consume({
        id: reply.id,
        producerId: reply.producerId,
        kind: reply.kind,
        rtpParameters: reply.rtpParameters as unknown as types.RtpParameters,
      });
      this.consumers.set(consumer.id, {
        consumer,
        participantId: reply.participantId,
        producerId: reply.producerId,
        kind: reply.kind,
      });
      consumer.on("transportclose", () => this.consumers.delete(consumer.id));
      await this.request("resumeConsumer", { consumerId: consumer.id });
      this.cb.onRemoteTrack?.(reply.participantId, consumer.track, reply.kind);
    } catch (err) {
      console.warn("[room] consume failed", err);
    }
  }

  private onProducerClosed(producerId: string, participantId: string): void {
    for (const [id, entry] of this.consumers) {
      if (entry.producerId === producerId) {
        try {
          entry.consumer.close();
        } catch {
          /* ignore */
        }
        this.consumers.delete(id);
        this.cb.onRemoteTrackEnded?.(participantId, entry.kind);
      }
    }
  }

  private onParticipantLeft(participantId: string): void {
    for (const [id, entry] of this.consumers) {
      if (entry.participantId === participantId) {
        try {
          entry.consumer.close();
        } catch {
          /* ignore */
        }
        this.consumers.delete(id);
        this.cb.onRemoteTrackEnded?.(participantId, entry.kind);
      }
    }
    this.participants = this.participants.filter((p) => p.id !== participantId);
    this.cb.onParticipants?.(this.participants);
  }

  private upsertParticipant(p: PublicParticipant): void {
    const idx = this.participants.findIndex((x) => x.id === p.id);
    if (idx >= 0) this.participants[idx] = p;
    else this.participants.push(p);
    this.cb.onParticipants?.([...this.participants]);
  }

  // --- Public controls -----------------------------------------------------
  async toggleMic(): Promise<boolean> {
    this.micOn = !this.micOn;
    const track = this.params.stream.getAudioTracks()[0];
    if (track) track.enabled = this.micOn;
    if (this.audioProducer) {
      if (this.micOn) this.audioProducer.resume();
      else this.audioProducer.pause();
    }
    this.send({ type: "media", micOn: this.micOn });
    this.updateSelf({ micOn: this.micOn });
    return this.micOn;
  }

  async toggleCam(): Promise<boolean> {
    this.camOn = !this.camOn;
    const track = this.params.stream.getVideoTracks()[0];
    if (track) track.enabled = this.camOn;
    if (this.videoProducer) {
      if (this.camOn) this.videoProducer.resume();
      else this.videoProducer.pause();
    }
    this.send({ type: "media", camOn: this.camOn });
    this.updateSelf({ camOn: this.camOn });
    return this.camOn;
  }

  private updateSelf(patch: Partial<PublicParticipant>): void {
    const me = this.participants.find((p) => p.id === this.params.participantId);
    if (me) {
      Object.assign(me, patch);
      this.cb.onParticipants?.([...this.participants]);
    }
  }

  sendChat(text: string, attachmentId?: string): void {
    this.send({ type: "chat", text, attachmentId });
  }
  startRecording(): void {
    this.send({ type: "recording", action: "start" });
  }
  stopRecording(): void {
    this.send({ type: "recording", action: "stop" });
  }
  endSession(): void {
    this.closedByUser = true;
    this.send({ type: "endSession" });
    this.teardownMedia();
    this.stopLocalTracks();
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }

  leave(): void {
    this.closedByUser = true;
    this.send({ type: "leave" });
    this.teardownMedia();
    this.stopLocalTracks();
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }

  destroy(): void {
    // React unmount path (e.g. HMR / Fast Refresh, route change). Do NOT stop
    // the local tracks here — `endSession`/`leave` already stopped them on the
    // user-initiated exit, and the camera light should not turn off across an
    // HMR-driven remount inside an active call.
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.teardownMedia();
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }

  private stopLocalTracks(): void {
    for (const t of this.params.stream.getTracks()) {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    }
  }

  private teardownMedia(): void {
    for (const { consumer } of this.consumers.values()) {
      try {
        consumer.close();
      } catch {
        /* ignore */
      }
    }
    this.consumers.clear();
    try {
      this.audioProducer?.close();
    } catch {
      /* ignore */
    }
    try {
      this.videoProducer?.close();
    } catch {
      /* ignore */
    }
    try {
      this.sendTransport?.close();
    } catch {
      /* ignore */
    }
    try {
      this.recvTransport?.close();
    } catch {
      /* ignore */
    }
    this.audioProducer = null;
    this.videoProducer = null;
    this.sendTransport = null;
    this.recvTransport = null;
    this.device = null;
  }

  // --- low level -----------------------------------------------------------
  private request(type: string, payload: Record<string, unknown>): Promise<ServerMessage> {
    const rid = `r${++this.ridSeq}`;
    return new Promise((resolve, reject) => {
      this.pending.set(rid, { resolve, reject });
      this.send({ type, rid, ...payload } as unknown as ClientMessage);
      setTimeout(() => {
        if (this.pending.delete(rid)) reject(new Error(`Request timed out: ${type}`));
      }, 15_000);
    });
  }

  private send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
