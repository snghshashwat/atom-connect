"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { RecordingBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { formatBytes, formatDuration } from "@/lib/format";
import type {
  ConnStatus,
} from "@/lib/rtc/client";
import { RoomClient } from "@/lib/rtc/client";
import type { PublicMessage, PublicParticipant, PublicRecording, PublicSession } from "@/lib/rtc/protocol";
import { CompositeRecorder, type RecorderTile } from "@/lib/recorder";
import { patchWebmDuration } from "@/lib/webmDuration";
import type { Creds, RoomSessionInfo } from "./RoomShell";
import { VideoTile, type TileData } from "./VideoTile";

const ROLE_COLOR: Record<string, string> = { agent: "#22b8cf", admin: "#7c5cff", customer: "#51cf66" };

export function CallStage({
  sessionId,
  creds,
  initialSession,
  stream,
  initialMicOn,
  initialCamOn,
}: {
  sessionId: string;
  creds: Creds;
  initialSession: RoomSessionInfo;
  stream: MediaStream;
  initialMicOn: boolean;
  initialCamOn: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const isAgent = creds.role === "agent" || creds.role === "admin";

  const engineRef = useRef<RoomClient | null>(null);
  const streamsRef = useRef<Map<string, MediaStream>>(new Map());
  const recorderRef = useRef<CompositeRecorder | null>(null);
  const recordingIdRef = useRef<string | null>(null);
  const participantsRef = useRef<PublicParticipant[]>([]);
  const callStartRef = useRef<number>(Date.now());

  const [participants, setParticipants] = useState<PublicParticipant[]>([]);
  const [session, setSession] = useState<PublicSession | RoomSessionInfo>(initialSession);
  const [messages, setMessages] = useState<PublicMessage[]>([]);
  const [recording, setRecording] = useState<PublicRecording | null>(null);
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [micOn, setMicOn] = useState(initialMicOn);
  const [camOn, setCamOn] = useState(initialCamOn);
  const [, setMediaTick] = useState(0);
  const bump = useCallback(() => setMediaTick((n) => n + 1), []);

  const [panel, setPanel] = useState<"none" | "chat" | "people">("none");
  const [unread, setUnread] = useState(0);
  const [recLocal, setRecLocal] = useState<"idle" | "recording" | "uploading">("idle");
  const recStartRef = useRef<number>(0);
  const [recElapsed, setRecElapsed] = useState(0);
  const [ended, setEnded] = useState<{ by?: string } | null>(null);
  const [elapsed, setElapsed] = useState(0);

  participantsRef.current = participants;

  // --- Engine lifecycle ----------------------------------------------------
  useEffect(() => {
    const engine = new RoomClient(
      { sessionId, participantId: creds.participantId, rejoinToken: creds.rejoinToken, stream, micOn: initialMicOn, camOn: initialCamOn },
      {
        onSession: (s) => setSession(s),
        onParticipants: (list) => setParticipants(list),
        onMessages: (list) => setMessages(list),
        onMessage: (m) => {
          setMessages((prev) => [...prev, m]);
          setPanel((p) => {
            if (p !== "chat" && m.fromId !== creds.participantId) setUnread((u) => u + 1);
            return p;
          });
        },
        onRecording: (r) => {
          setRecording(r);
          if (r && (r.status === "recording" || r.status === "processing")) recordingIdRef.current = r.id;
        },
        onStatus: (s) => {
          setStatus(s);
          if (s === "connected") callStartRef.current = callStartRef.current || Date.now();
        },
        onError: (msg) => toast(msg, "error"),
        onSessionEnded: (by) => {
          if (recorderRef.current) void finishRecording();
          setEnded({ by });
        },
        onRemoteTrack: (pid, track, kind) => {
          let s = streamsRef.current.get(pid);
          if (!s) {
            s = new MediaStream();
            streamsRef.current.set(pid, s);
          }
          s.getTracks().filter((t) => t.kind === kind).forEach((t) => s!.removeTrack(t));
          s.addTrack(track);
          bump();
        },
        onRemoteTrackEnded: (pid, kind) => {
          const s = streamsRef.current.get(pid);
          if (s) s.getTracks().filter((t) => t.kind === kind).forEach((t) => s.removeTrack(t));
          bump();
        },
      },
    );
    engineRef.current = engine;
    engine.connect();
    return () => engine.destroy();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Elapsed timer.
  useEffect(() => {
    const t = setInterval(() => {
      const started = "startedAt" in session && session.startedAt ? new Date(session.startedAt).getTime() : callStartRef.current;
      setElapsed(Date.now() - started);
      if (recStartRef.current) setRecElapsed(Date.now() - recStartRef.current);
    }, 1000);
    return () => clearInterval(t);
  }, [session]);

  // --- Tiles ---------------------------------------------------------------
  // Computed every render (re-rendered on participants/mic/cam changes and on
  // `bump()` when remote tracks arrive) so each tile always carries the current
  // MediaStream from streamsRef.
  const tiles: TileData[] = participants
    .filter((p) => p.state !== "left")
    .map((p) => {
      const isYou = p.id === creds.participantId;
      return {
        participantId: p.id,
        name: p.name,
        role: p.role,
        isYou,
        micOn: isYou ? micOn : p.micOn,
        camOn: isYou ? camOn : p.camOn,
        color: ROLE_COLOR[p.role] || "#7c5cff",
        state: p.state,
        stream: isYou ? stream : streamsRef.current.get(p.id) ?? null,
      };
    });

  const buildRecorderTiles = useCallback((): RecorderTile[] => {
    return participantsRef.current
      .filter((p) => p.state !== "left")
      .map((p) => ({
        id: p.id,
        name: p.id === creds.participantId ? `${p.name} (You)` : p.name,
        color: ROLE_COLOR[p.role] || "#7c5cff",
        stream: p.id === creds.participantId ? stream : streamsRef.current.get(p.id) ?? null,
      }));
  }, [creds.participantId, stream]);

  // --- Controls ------------------------------------------------------------
  async function toggleMic() {
    const on = await engineRef.current!.toggleMic();
    setMicOn(on);
  }
  async function toggleCam() {
    const on = await engineRef.current!.toggleCam();
    setCamOn(on);
  }

  function openChat() {
    setPanel((p) => (p === "chat" ? "none" : "chat"));
    setUnread(0);
  }

  async function finishRecording(): Promise<void> {
    const rec = recorderRef.current;
    if (!rec) return;
    recorderRef.current = null;
    recStartRef.current = 0;
    setRecLocal("uploading");
    const { blob, durationMs } = await rec.stop();
    const recId = recordingIdRef.current;
    if (recId && blob.size > 0) {
      let finalBlob = blob;
      try {
        finalBlob = await patchWebmDuration(blob, durationMs);
      } catch {
        // If patching fails for any reason fall back to the original blob —
        // it still plays in Chromium-based browsers.
        finalBlob = blob;
      }
      try {
        const fd = new FormData();
        fd.append("file", finalBlob, "recording.webm");
        fd.append("durationMs", String(durationMs));
        const res = await fetch(`/api/recordings/${recId}/upload`, { method: "POST", body: fd });
        if (!res.ok) toast("Recording upload failed", "error");
      } catch {
        toast("Recording upload failed", "error");
      }
    }
    setRecLocal("idle");
  }

  async function toggleRecording() {
    if (!isAgent) return;
    if (recLocal === "recording") {
      engineRef.current!.stopRecording();
      await finishRecording();
      toast("Recording saved", "success");
      return;
    }
    if (recLocal !== "idle") return;
    if (!CompositeRecorder.supported) {
      toast("Recording isn't supported in this browser", "error");
      return;
    }
    recorderRef.current = new CompositeRecorder(buildRecorderTiles);
    recorderRef.current.start();
    setRecLocal("recording");
    recStartRef.current = Date.now();
    setRecElapsed(0);
    engineRef.current!.startRecording();
    toast("Recording started", "success");
  }

  const fileInputRef = useRef<HTMLInputElement>(null);
  async function shareFile(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/files`, {
        method: "POST",
        headers: { "x-participant-id": creds.participantId, "x-rejoin-token": creds.rejoinToken },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "Upload failed", "error");
      engineRef.current!.sendChat("", data.attachment.id);
    } catch {
      toast("Upload failed", "error");
    }
  }

  async function leaveOrEnd() {
    if (isAgent) {
      if (recorderRef.current) await finishRecording();
      engineRef.current!.endSession();
      setEnded({ by: creds.name });
    } else {
      engineRef.current!.leave();
      setEnded({});
    }
    sessionStorage.removeItem(`atom_creds_${sessionId}`);
  }

  // --- Ended screen --------------------------------------------------------
  if (ended) {
    sessionStorage.removeItem(`atom_creds_${sessionId}`);
    return (
      <main className="aurora" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20 }}>
        <div className="card fade-in" style={{ padding: 36, maxWidth: 420, textAlign: "center" }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
            <Logo withText={false} size={42} />
          </div>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>Call ended</h1>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 22 }}>
            {ended.by ? `This session was ended by ${ended.by}.` : "You left the session."}
            {isAgent ? " The full record is saved to your dashboard." : " Thanks for using Atom Connect."}
          </p>
          {isAgent ? (
            <button className="btn btn-primary btn-block" onClick={() => router.push("/dashboard")}>
              Back to dashboard
            </button>
          ) : (
            <Link className="btn btn-primary btn-block" href="/">Done</Link>
          )}
        </div>
      </main>
    );
  }

  return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
      {/* Top bar */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px clamp(12px,3vw,24px)",
          borderBottom: "1px solid var(--border)",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
          <Logo withText={false} size={30} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {session.title}
            </div>
            <div className="text-faint" style={{ fontSize: 12 }}>
              <Icon name="clock" size={11} /> {formatDuration(elapsed)}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {recLocal === "recording" && (
            <span className="badge badge-recording" title="Recording">
              <span className="dot dot-live" /> REC <span className="mono" style={{ marginLeft: 4 }}>{formatRecClock(recElapsed)}</span>
            </span>
          )}
          {recLocal === "uploading" && <span className="badge badge-processing"><Icon name="refresh" size={12} className="spin" /> Saving</span>}
          {recLocal === "idle" && recording?.status === "ready" && <RecordingBadge status="ready" />}
          {status === "reconnecting" && <span className="badge badge-processing"><Icon name="refresh" size={12} className="spin" /> Reconnecting</span>}
          {status === "connected" && <span className="badge"><span className="dot dot-online" /> Connected</span>}
          {status === "error" && <span className="badge badge-live"><Icon name="alert" size={12} /> Disconnected</span>}
        </div>
      </header>

      <div className="call-body" style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* Stage */}
        <div style={{ flex: 1, padding: "clamp(10px,2vw,20px)", minWidth: 0, display: "flex" }}>
          <div
            style={{
              flex: 1,
              display: "grid",
              gap: 12,
              gridTemplateColumns: tiles.length <= 1 ? "1fr" : "repeat(2, 1fr)",
              gridAutoRows: "1fr",
              alignContent: "center",
            }}
          >
            {tiles.map((t) => (
              <VideoTile key={t.participantId} tile={t} />
            ))}
          </div>
        </div>

        {/* Side panel */}
        {panel !== "none" && (
          <aside
            className="slide-up call-panel"
            style={{
              width: "min(360px, 86vw)",
              borderLeft: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              background: "var(--bg-2)",
            }}
          >
            <div style={{ display: "flex", borderBottom: "1px solid var(--border)" }}>
              {(["chat", "people"] as const).map((tb) => (
                <button
                  key={tb}
                  className="btn btn-subtle"
                  onClick={() => setPanel(tb)}
                  style={{
                    flex: 1,
                    height: 46,
                    borderRadius: 0,
                    color: panel === tb ? "var(--text)" : "var(--text-muted)",
                    borderBottom: panel === tb ? "2px solid var(--accent)" : "2px solid transparent",
                    textTransform: "capitalize",
                  }}
                >
                  {tb === "chat" ? "Chat" : `People (${tiles.length})`}
                </button>
              ))}
              <button className="icon-btn" onClick={() => setPanel("none")} style={{ width: 46, height: 46, borderRadius: 0, border: "none" }}>
                <Icon name="x" size={16} />
              </button>
            </div>
            {panel === "chat" ? (
              <ChatPanel
                messages={messages}
                meId={creds.participantId}
                creds={creds}
                onSend={(text) => engineRef.current!.sendChat(text)}
                onFile={(f) => shareFile(f)}
                fileInputRef={fileInputRef}
              />
            ) : (
              <PeoplePanel tiles={tiles} />
            )}
          </aside>
        )}
      </div>

      {/* Control bar */}
      <footer
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          padding: "12px",
          borderTop: "1px solid var(--border)",
          position: "relative",
        }}
      >
        <button className={`ctrl ${micOn ? "" : "is-off"}`} onClick={toggleMic} title="Microphone">
          <Icon name={micOn ? "mic" : "micOff"} size={20} />
          <span className="ctrl-label">{micOn ? "Mute" : "Unmute"}</span>
        </button>
        <button className={`ctrl ${camOn ? "" : "is-off"}`} onClick={toggleCam} title="Camera">
          <Icon name={camOn ? "video" : "videoOff"} size={20} />
          <span className="ctrl-label">{camOn ? "Stop" : "Start"}</span>
        </button>
        <button className={`ctrl ${panel === "chat" ? "is-active" : ""}`} onClick={openChat} title="Chat" style={{ position: "relative" }}>
          <Icon name="message" size={20} />
          <span className="ctrl-label">Chat</span>
          {unread > 0 && (
            <span style={{ position: "absolute", top: 6, right: 10, background: "var(--danger)", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: 999, minWidth: 16, height: 16, display: "grid", placeItems: "center", padding: "0 4px" }}>
              {unread}
            </span>
          )}
        </button>
        <button className={`ctrl ${panel === "people" ? "is-active" : ""}`} onClick={() => setPanel((p) => (p === "people" ? "none" : "people"))} title="People">
          <Icon name="users" size={20} />
          <span className="ctrl-label">People</span>
        </button>
        {isAgent && (
          <button
            className={`ctrl ${recLocal === "recording" ? "is-off" : ""}`}
            onClick={toggleRecording}
            disabled={recLocal === "uploading"}
            title="Record"
          >
            <Icon name={recLocal === "recording" ? "stop" : "record"} size={20} />
            <span className="ctrl-label">{recLocal === "recording" ? "Stop" : recLocal === "uploading" ? "Saving" : "Record"}</span>
          </button>
        )}
        <button className="ctrl ctrl-end" onClick={leaveOrEnd} title={isAgent ? "End call" : "Leave"}>
          <Icon name="phoneOff" size={20} />
          <span className="ctrl-label">{isAgent ? "End" : "Leave"}</span>
        </button>
      </footer>

      {status === "error" && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(4,5,12,0.75)", display: "grid", placeItems: "center", zIndex: 300 }}>
          <div className="card" style={{ padding: 32, textAlign: "center", maxWidth: 380 }}>
            <Icon name="alert" size={28} />
            <h2 style={{ fontSize: 18, margin: "10px 0 8px" }}>Connection lost</h2>
            <p className="text-muted" style={{ fontSize: 14, marginBottom: 18 }}>
              We couldn&apos;t reconnect you to the session.
            </p>
            <button className="btn btn-primary btn-block" onClick={() => location.reload()}>
              <Icon name="refresh" size={16} /> Reconnect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Chat panel ------------------------------------------------------------
function ChatPanel({
  messages,
  meId,
  creds,
  onSend,
  onFile,
  fileInputRef,
}: {
  messages: PublicMessage[];
  meId: string;
  creds: Creds;
  onSend: (text: string) => void;
  onFile: (f: File) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText("");
  }

  const fileUrl = (id: string) => `/api/files/${id}?pid=${encodeURIComponent(creds.participantId)}&t=${encodeURIComponent(creds.rejoinToken)}`;

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.length === 0 && (
          <p className="text-faint" style={{ fontSize: 13, textAlign: "center", marginTop: 20 }}>
            No messages yet. Say hello 👋
          </p>
        )}
        {messages.map((m) => {
          const mine = m.fromId === meId;
          return (
            <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%" }}>
              {!mine && <div className="text-faint" style={{ fontSize: 11.5, marginBottom: 3, marginLeft: 4 }}>{m.fromName}</div>}
              <div
                style={{
                  padding: m.attachment && !m.text ? 6 : "8px 12px",
                  borderRadius: 14,
                  borderTopRightRadius: mine ? 4 : 14,
                  borderTopLeftRadius: mine ? 14 : 4,
                  background: mine ? "var(--accent)" : "var(--surface-2)",
                  color: mine ? "#fff" : "var(--text)",
                  fontSize: 14,
                  lineHeight: 1.45,
                  wordBreak: "break-word",
                }}
              >
                {m.text}
                {m.attachment && (
                  m.attachment.mime.startsWith("image/") ? (
                    <a href={fileUrl(m.attachment.id)} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={fileUrl(m.attachment.id)} alt={m.attachment.name} style={{ maxWidth: "100%", borderRadius: 8, display: "block", marginTop: m.text ? 6 : 0 }} />
                    </a>
                  ) : (
                    <a
                      href={fileUrl(m.attachment.id)}
                      target="_blank"
                      rel="noreferrer"
                      style={{ display: "flex", alignItems: "center", gap: 8, marginTop: m.text ? 6 : 0, textDecoration: "underline" }}
                    >
                      <Icon name="file" size={16} /> {m.attachment.name}
                      <span style={{ opacity: 0.7 }}>({formatBytes(m.attachment.size)})</span>
                    </a>
                  )
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} style={{ display: "flex", gap: 8, padding: 12, borderTop: "1px solid var(--border)" }}>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
        <button type="button" className="icon-btn" onClick={() => fileInputRef.current?.click()} title="Share a file">
          <Icon name="paperclip" size={18} />
        </button>
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message…"
          style={{ flex: 1 }}
        />
        <button type="submit" className="icon-btn" style={{ background: "var(--accent)", borderColor: "transparent", color: "#fff" }} title="Send">
          <Icon name="send" size={17} />
        </button>
      </form>
    </div>
  );
}

function formatRecClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

// --- People panel ----------------------------------------------------------
function PeoplePanel({ tiles }: { tiles: TileData[] }) {
  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      {tiles.map((t) => (
        <div key={t.participantId} className="card" style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, boxShadow: "none" }}>
          <span className="avatar" style={{ width: 32, height: 32, fontSize: 12, background: t.color }}>
            {t.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>
              {t.name}{t.isYou ? " (You)" : ""}
            </div>
            <div className="text-faint" style={{ fontSize: 12, textTransform: "capitalize" }}>{t.role}</div>
          </div>
          <span style={{ color: t.micOn ? "var(--text-muted)" : "var(--danger)" }}>
            <Icon name={t.micOn ? "mic" : "micOff"} size={16} />
          </span>
          <span style={{ color: t.camOn ? "var(--text-muted)" : "var(--danger)" }}>
            <Icon name={t.camOn ? "video" : "videoOff"} size={16} />
          </span>
        </div>
      ))}
    </div>
  );
}
