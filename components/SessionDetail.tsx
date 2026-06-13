"use client";

import { useEffect, useState } from "react";
import type { SessionDetailDTO } from "@/lib/dto";
import { formatBytes, formatClock, formatDateTime, formatDuration, initialsOf } from "@/lib/format";
import { Icon } from "./Icon";
import { RecordingBadge, SessionStatusBadge } from "./StatusBadge";

const ROLE_COLOR: Record<string, string> = { agent: "#22b8cf", admin: "#7c5cff", customer: "#51cf66" };

export function SessionDetail({ sessionId }: { sessionId: string }) {
  const [detail, setDetail] = useState<SessionDetailDTO | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"people" | "activity" | "chat" | "recordings">("people");

  useEffect(() => {
    let alive = true;
    fetch(`/api/sessions/${sessionId}`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.error) setError(d.error);
        else setDetail(d.session);
      })
      .catch(() => alive && setError("Failed to load session"));
    return () => {
      alive = false;
    };
  }, [sessionId]);

  if (error) return <p className="field-error">{error}</p>;
  if (!detail) return <div className="skeleton" style={{ height: 200 }} />;

  const tabs = [
    { id: "people", label: `People (${detail.participants.length})`, icon: "users" },
    { id: "activity", label: `Activity (${detail.events.length})`, icon: "signal" },
    { id: "chat", label: `Chat (${detail.messages.length})`, icon: "message" },
    { id: "recordings", label: `Recordings (${detail.recordings.length})`, icon: "record" },
  ] as const;

  return (
    <div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <SessionStatusBadge status={detail.status} />
        <span className="text-faint" style={{ fontSize: 12.5 }}>
          <Icon name="clock" size={12} /> {formatDuration(detail.durationMs)} · started {formatDateTime(detail.startedAt)}
        </span>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            className="btn btn-subtle btn-sm"
            onClick={() => setTab(t.id)}
            style={{ background: tab === t.id ? "rgba(255,255,255,0.07)" : "transparent", color: tab === t.id ? "var(--text)" : "var(--text-muted)" }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "people" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {detail.participants.map((p) => (
            <div key={p.id} className="card" style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, boxShadow: "none" }}>
              <span className="avatar" style={{ background: ROLE_COLOR[p.role], width: 30, height: 30, fontSize: 11 }}>
                {initialsOf(p.name)}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{p.name} <span className="text-faint" style={{ fontWeight: 400 }}>· {p.role}</span></div>
                <div className="text-faint" style={{ fontSize: 12 }}>
                  Joined {formatClock(p.joinedAt)} · {formatDuration(p.durationMs)}
                  {p.leftAt ? ` · left ${formatClock(p.leftAt)}` : ""}
                </div>
              </div>
              <span className="badge" style={{ textTransform: "capitalize" }}>{p.state}</span>
            </div>
          ))}
        </div>
      )}

      {tab === "activity" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {detail.events.map((e) => (
            <div key={e.id} style={{ display: "flex", gap: 10, padding: "7px 4px", fontSize: 13, alignItems: "baseline" }}>
              <span className="text-faint mono" style={{ fontSize: 11.5, width: 52, flex: "none" }}>{formatClock(e.ts)}</span>
              <span className="dot" style={{ marginTop: 6 }} />
              <span style={{ flex: 1 }}>{e.detail}</span>
            </div>
          ))}
        </div>
      )}

      {tab === "chat" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {detail.messages.length === 0 && <p className="text-faint" style={{ fontSize: 13 }}>No messages in this session.</p>}
          {detail.messages.map((m) => (
            <div key={m.id}>
              <div style={{ fontSize: 12, marginBottom: 2 }}>
                <strong>{m.fromName}</strong> <span className="text-faint">· {formatClock(m.ts)}</span>
              </div>
              {m.text && <div style={{ fontSize: 13.5 }}>{m.text}</div>}
              {m.attachment && (
                <a className="btn btn-ghost btn-sm" style={{ marginTop: 4 }} href={`/api/files/${m.attachment.id}`} target="_blank" rel="noreferrer">
                  <Icon name={m.attachment.mime.startsWith("image/") ? "image" : "file"} size={14} /> {m.attachment.name}
                  <span className="text-faint">({formatBytes(m.attachment.size)})</span>
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "recordings" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {detail.recordings.length === 0 && <p className="text-faint" style={{ fontSize: 13 }}>No recordings for this session.</p>}
          {detail.recordings.map((r) => (
            <div key={r.id} className="card" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, boxShadow: "none" }}>
              <RecordingBadge status={r.status} />
              <div style={{ flex: 1 }}>
                <div className="text-faint" style={{ fontSize: 12 }}>
                  by {r.startedByName} · {formatDateTime(r.startedAt)}
                  {r.size ? ` · ${formatBytes(r.size)}` : ""}
                </div>
              </div>
              {r.status === "ready" && r.hasFile && (
                <div style={{ display: "flex", gap: 6 }}>
                  <a className="btn btn-ghost btn-sm" href={`/recordings/${r.id}`}>
                    <Icon name="play" size={14} /> Play
                  </a>
                  <a className="btn btn-ghost btn-sm" href={`/api/recordings/${r.id}`} download>
                    <Icon name="download" size={14} /> Download
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
