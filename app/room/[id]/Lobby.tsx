"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { initialsOf } from "@/lib/format";
import type { Creds, RoomSessionInfo } from "./RoomShell";

export function Lobby({
  session,
  creds,
  onJoin,
}: {
  session: RoomSessionInfo;
  creds: Creds;
  onJoin: (p: { stream: MediaStream; micOn: boolean; camOn: boolean }) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  // Set once the user has clicked Join — the stream is now owned by CallStage
  // and the unmount cleanup must NOT stop its tracks.
  const handedOffRef = useRef(false);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState<string>("");
  const [micId, setMicId] = useState<string>("");
  const [level, setLevel] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "denied" | "error">("loading");

  const meter = useCallback((stream: MediaStream) => {
    try {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") audioCtxRef.current.close().catch(() => {});
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setLevel(Math.min(1, avg / 90));
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      /* metering is best-effort */
    }
  }, []);

  const acquire = useCallback(
    async (videoDev?: string, audioDev?: string) => {
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoDev ? { deviceId: { exact: videoDev } } : true,
          audio: audioDev ? { deviceId: { exact: audioDev } } : true,
        });
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        const devices = await navigator.mediaDevices.enumerateDevices();
        setCams(devices.filter((d) => d.kind === "videoinput"));
        setMics(devices.filter((d) => d.kind === "audioinput"));
        if (!videoDev) setCamId(stream.getVideoTracks()[0]?.getSettings().deviceId || "");
        if (!audioDev) setMicId(stream.getAudioTracks()[0]?.getSettings().deviceId || "");
        meter(stream);
        setStatus("ready");
      } catch (err) {
        const name = (err as DOMException)?.name;
        setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
      }
    },
    [meter],
  );

  useEffect(() => {
    const first = window.setTimeout(() => void acquire(), 0);
    return () => {
      window.clearTimeout(first);
      cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") audioCtxRef.current.close().catch(() => {});
      // Only stop tracks if the user never made it into the call. After Join,
      // ownership transfers to CallStage / RoomClient.
      if (!handedOffRef.current) streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [acquire]);

  function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
  }
  function toggleCam() {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
  }

  function join() {
    cancelAnimationFrame(rafRef.current);
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") audioCtxRef.current.close().catch(() => {});
    const stream = streamRef.current ?? new MediaStream();
    stream.getAudioTracks().forEach((t) => (t.enabled = micOn));
    stream.getVideoTracks().forEach((t) => (t.enabled = camOn));
    handedOffRef.current = true;
    onJoin({ stream, micOn: micOn && stream.getAudioTracks().length > 0, camOn: camOn && stream.getVideoTracks().length > 0 });
  }

  function joinWithoutDevices() {
    cancelAnimationFrame(rafRef.current);
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") audioCtxRef.current.close().catch(() => {});
    // We're handing over an empty stream, but tracks (if any) on streamRef
    // would still be ours to stop — leave that to the normal cleanup.
    onJoin({ stream: new MediaStream(), micOn: false, camOn: false });
  }

  const roleLabel = creds.role === "customer" ? "joining as customer" : `joining as ${creds.role}`;

  return (
    <main className="aurora" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <header style={{ padding: "20px clamp(16px,4vw,40px)" }}>
        <Logo />
      </header>
      <div
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.3fr) minmax(280px, 0.7fr)",
          gap: 28,
          alignItems: "center",
          padding: "0 clamp(16px,5vw,60px) 40px",
          maxWidth: 1040,
          margin: "0 auto",
          width: "100%",
        }}
      >
        <div className="tile" style={{ aspectRatio: "16 / 10", maxWidth: 620 }}>
          <video ref={videoRef} autoPlay playsInline muted style={{ transform: "scaleX(-1)", opacity: camOn && status === "ready" ? 1 : 0 }} />
          {(!camOn || status !== "ready") && (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
              <span className="avatar" style={{ width: 84, height: 84, fontSize: 30, background: "var(--accent)" }}>
                {initialsOf(creds.name)}
              </span>
            </div>
          )}
          {status === "denied" && (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(8,9,15,0.7)", padding: 24, textAlign: "center" }}>
              <div>
                <Icon name="videoOff" size={28} />
                <p style={{ marginTop: 10, fontSize: 14 }}>Camera & microphone are blocked.</p>
                <p className="text-faint" style={{ fontSize: 12.5, marginTop: 4 }}>Allow access in your browser, then retry.</p>
                <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => acquire()}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              </div>
            </div>
          )}
          <div className="tile-label">
            <span className={`dot ${micOn ? "dot-online" : ""}`} /> {creds.name} (You)
          </div>
        </div>

        <div>
          <h1 style={{ fontSize: 22, marginBottom: 4 }}>{session.title}</h1>
          <p className="text-muted" style={{ fontSize: 13.5, marginBottom: 20 }}>
            with {session.agentName} · {roleLabel}
          </p>

          <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
            <button className={`ctrl ${micOn ? "" : "is-off"}`} onClick={toggleMic} style={{ width: 54, height: 54 }} aria-label="Toggle microphone">
              <Icon name={micOn ? "mic" : "micOff"} size={20} />
            </button>
            <button className={`ctrl ${camOn ? "" : "is-off"}`} onClick={toggleCam} style={{ width: 54, height: 54 }} aria-label="Toggle camera">
              <Icon name={camOn ? "video" : "videoOff"} size={20} />
            </button>
            <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, padding: "0 12px", borderRadius: 14, border: "1px solid var(--border)", background: "rgba(255,255,255,0.03)" }}>
              <Icon name="mic" size={14} />
              <div style={{ flex: 1, height: 6, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                <div style={{ width: `${Math.round((micOn ? level : 0) * 100)}%`, height: "100%", background: "linear-gradient(90deg,#34d399,#22d3ee)", transition: "width 80ms" }} />
              </div>
            </div>
          </div>

          {status === "ready" && (cams.length > 1 || mics.length > 1) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
              {cams.length > 1 && (
                <select
                  className="select"
                  value={camId}
                  onChange={(e) => {
                    setCamId(e.target.value);
                    acquire(e.target.value, micId || undefined);
                  }}
                >
                  {cams.map((c) => <option key={c.deviceId} value={c.deviceId}>{c.label || "Camera"}</option>)}
                </select>
              )}
              {mics.length > 1 && (
                <select
                  className="select"
                  value={micId}
                  onChange={(e) => {
                    setMicId(e.target.value);
                    acquire(camId || undefined, e.target.value);
                  }}
                >
                  {mics.map((m) => <option key={m.deviceId} value={m.deviceId}>{m.label || "Microphone"}</option>)}
                </select>
              )}
            </div>
          )}

          {session.status === "ended" ? (
            <p className="field-error">This session has already ended.</p>
          ) : status === "denied" || status === "error" ? (
            <button className="btn btn-ghost btn-block btn-lg" onClick={joinWithoutDevices}>
              Join without camera & mic
            </button>
          ) : (
            <button className="btn btn-primary btn-block btn-lg" onClick={join} disabled={status === "loading"}>
              {status === "loading" ? <Icon name="refresh" size={18} className="spin" /> : <Icon name="video" size={18} />}
              {status === "loading" ? "Checking devices…" : "Join now"}
            </button>
          )}
          <p className="text-faint" style={{ fontSize: 12, marginTop: 12, display: "flex", gap: 6, alignItems: "center" }}>
            <Icon name="shield" size={13} /> Your media is relayed by Atom&apos;s own server — never peer-to-peer.
          </p>
        </div>
      </div>
    </main>
  );
}
