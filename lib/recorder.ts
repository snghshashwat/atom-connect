"use client";

// CompositeRecorder records the whole call from the agent's browser: it draws
// every participant tile onto a canvas grid and mixes all audio tracks into a
// single stream, then encodes it with MediaRecorder. The finished WebM is
// uploaded to the server, which marks the recording "ready" for download.
//
// (The SFU already relays both streams; compositing client-side avoids a native
// ffmpeg dependency while still producing one combined, downloadable file.)

export interface RecorderTile {
  id: string;
  name: string;
  stream: MediaStream | null;
  color: string;
}

function pickMimeType(): string {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=h264,opus",
    "video/webm",
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c)) return c;
  }
  return "video/webm";
}

export class CompositeRecorder {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audioCtx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private connected = new Set<string>();
  private videos = new Map<string, HTMLVideoElement>();
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private raf = 0;
  private audioScan: ReturnType<typeof setInterval> | null = null;
  private startedAt = 0;
  readonly mimeType = pickMimeType();

  constructor(private getTiles: () => RecorderTile[]) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 1280;
    this.canvas.height = 720;
    this.ctx = this.canvas.getContext("2d")!;
  }

  static get supported(): boolean {
    return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
  }

  start(): void {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AC();
    this.dest = this.audioCtx.createMediaStreamDestination();
    this.connectAudio();
    this.audioScan = setInterval(() => this.connectAudio(), 700);

    const canvasStream = this.canvas.captureStream(25);
    const mixed = new MediaStream([...canvasStream.getVideoTracks(), ...this.dest.stream.getAudioTracks()]);

    this.recorder = new MediaRecorder(mixed, { mimeType: this.mimeType });
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(1000);
    this.startedAt = Date.now();
    this.draw();
  }

  private connectAudio(): void {
    if (!this.audioCtx || !this.dest) return;
    for (const tile of this.getTiles()) {
      if (!tile.stream) continue;
      for (const track of tile.stream.getAudioTracks()) {
        if (this.connected.has(track.id)) continue;
        try {
          const src = this.audioCtx.createMediaStreamSource(new MediaStream([track]));
          src.connect(this.dest);
          this.connected.add(track.id);
        } catch {
          /* ignore */
        }
      }
    }
  }

  private videoFor(tile: RecorderTile): HTMLVideoElement | null {
    const track = tile.stream?.getVideoTracks().find((t) => t.readyState === "live" && t.enabled);
    if (!track) return null;
    let v = this.videos.get(tile.id);
    if (!v) {
      v = document.createElement("video");
      v.autoplay = true;
      v.muted = true;
      v.playsInline = true;
      this.videos.set(tile.id, v);
    }
    if (v.srcObject !== tile.stream) {
      v.srcObject = tile.stream;
      v.play().catch(() => {});
    }
    return v.readyState >= 2 ? v : null;
  }

  private draw = (): void => {
    const { ctx, canvas } = this;
    const tiles = this.getTiles();
    ctx.fillStyle = "#0c0e1a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const n = Math.max(1, tiles.length);
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const gap = 12;
    const cw = (canvas.width - gap * (cols + 1)) / cols;
    const ch = (canvas.height - gap * (rows + 1)) / rows;

    tiles.forEach((tile, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = gap + col * (cw + gap);
      const y = gap + row * (ch + gap);
      ctx.save();
      roundRect(ctx, x, y, cw, ch, 14);
      ctx.clip();
      ctx.fillStyle = "#161a32";
      ctx.fillRect(x, y, cw, ch);

      const video = this.videoFor(tile);
      if (video) {
        drawCover(ctx, video, x, y, cw, ch);
      } else {
        // Placeholder with initials.
        const cx = x + cw / 2;
        const cy = y + ch / 2 - 8;
        const r = Math.min(cw, ch) * 0.16;
        ctx.fillStyle = tile.color;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = `600 ${Math.round(r)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(initials(tile.name), cx, cy);
      }
      // Name label
      ctx.fillStyle = "rgba(8,9,15,0.6)";
      ctx.font = "600 16px sans-serif";
      const label = tile.name;
      const tw = ctx.measureText(label).width;
      roundRect(ctx, x + 12, y + ch - 36, tw + 20, 24, 8);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x + 22, y + ch - 24);
      ctx.restore();
    });

    this.raf = requestAnimationFrame(this.draw);
  };

  stop(): Promise<{ blob: Blob; durationMs: number }> {
    return new Promise((resolve) => {
      cancelAnimationFrame(this.raf);
      if (this.audioScan) clearInterval(this.audioScan);
      const durationMs = Date.now() - this.startedAt;
      const finalize = () => {
        this.cleanup();
        resolve({ blob: new Blob(this.chunks, { type: this.mimeType }), durationMs });
      };
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.onstop = finalize;
        this.recorder.stop();
      } else {
        finalize();
      }
    });
  }

  private cleanup(): void {
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.dest = null;
    for (const v of this.videos.values()) v.srcObject = null;
    this.videos.clear();
    this.connected.clear();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, x: number, y: number, w: number, h: number) {
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function initials(name: string): string {
  return name.split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
}
