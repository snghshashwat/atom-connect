"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { SessionDetail } from "@/components/SessionDetail";
import { RecordingBadge, SessionStatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import type { SessionSummaryDTO } from "@/lib/dto";
import { formatDateTime, formatDuration, formatRelative } from "@/lib/format";

interface Stats {
  activeRooms: number;
  connectedParticipants: number;
  messagesTotal: number;
  recordingsTotal: number;
  wsErrors: number;
  callErrors: number;
}

export function AdminClient() {
  const toast = useToast();
  const [stats, setStats] = useState<Stats | null>(null);
  const [sessions, setSessions] = useState<SessionSummaryDTO[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState<SessionSummaryDTO | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/live");
      if (!res.ok) return;
      const data = await res.json();
      setStats(data.stats);
      setSessions(data.sessions);
    } catch {
      /* keep last good */
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const t = setInterval(load, 3000);
    return () => {
      window.clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function forceEnd(id: string) {
    const res = await fetch(`/api/sessions/${id}/end`, { method: "POST" });
    if (res.ok) {
      toast("Session ended", "success");
      load();
    } else {
      toast("Could not end session", "error");
    }
    setConfirmEnd(null);
  }

  async function reset() {
    const res = await fetch("/api/admin/reset", { method: "POST" });
    if (res.ok) {
      toast("Demo data reset", "success");
      load();
    }
  }

  const live = sessions.filter((s) => s.status === "live");
  const liveActiveSessions = sessions.filter((s) => s.status === "live").length;

  const cards = [
    { label: "Live sessions", value: liveActiveSessions, icon: "video", accent: "var(--danger)" },
    { label: "Connected now", value: stats?.connectedParticipants ?? 0, icon: "users", accent: "var(--success)" },
    { label: "Media rooms", value: stats?.activeRooms ?? 0, icon: "signal", accent: "var(--accent-2)" },
    { label: "Total sessions", value: sessions.length, icon: "monitor", accent: "var(--accent)" },
    { label: "Chat messages", value: stats?.messagesTotal ?? 0, icon: "message", accent: "var(--info)" },
    { label: "Errors", value: (stats?.wsErrors ?? 0) + (stats?.callErrors ?? 0), icon: "alert", accent: "var(--warning)" },
  ];

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 22, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 26, marginBottom: 4 }}>Operations</h1>
          <p className="text-muted" style={{ fontSize: 14 }}>
            Live sessions, history and event logs across all agents.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <a className="btn btn-ghost" href="/api/metrics" target="_blank" rel="noreferrer">
            <Icon name="signal" size={16} /> Metrics
          </a>
          <button className="btn btn-ghost" onClick={reset}>
            <Icon name="refresh" size={16} /> Reset demo
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 28 }}>
        {cards.map((c) => (
          <div key={c.label} className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="text-muted" style={{ fontSize: 12.5 }}>{c.label}</span>
              <span style={{ color: c.accent, display: "inline-flex" }}><Icon name={c.icon} size={16} /></span>
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, marginTop: 6, letterSpacing: "-0.02em" }}>{c.value}</div>
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: 16, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
        <span className="dot dot-live" /> Live now ({live.length})
      </h2>
      {live.length === 0 ? (
        <div className="card" style={{ padding: 24, textAlign: "center", marginBottom: 28 }}>
          <p className="text-faint" style={{ fontSize: 13.5 }}>No live sessions right now.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10, marginBottom: 28 }}>
          {live.map((s) => (
            <div key={s.id} className="card" style={{ padding: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 200, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 15 }}>{s.title}</strong>
                  <SessionStatusBadge status={s.status} />
                  {s.recording && <RecordingBadge status={s.recording.status} />}
                </div>
                <p className="text-muted" style={{ fontSize: 13 }}>
                  {s.agentName} · {s.activeCount} in call · {formatDuration(s.durationMs)}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setDetailId(s.id)}>
                  <Icon name="eye" size={15} /> Details
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => setConfirmEnd(s)}>
                  <Icon name="phoneOff" size={15} /> End
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 style={{ fontSize: 16, marginBottom: 12 }}>All sessions</h2>
      <div className="card" style={{ overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--text-faint)", fontSize: 12 }}>
              <th style={th}>Session</th>
              <th style={th}>Agent</th>
              <th style={th}>Status</th>
              <th style={th}>People</th>
              <th style={th}>Duration</th>
              <th style={th}>When</th>
              <th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={td}>{s.title}</td>
                <td style={td} className="text-muted">{s.agentName}</td>
                <td style={td}><SessionStatusBadge status={s.status} /></td>
                <td style={td} className="text-muted">{s.participantCount}</td>
                <td style={td} className="text-muted">{formatDuration(s.durationMs)}</td>
                <td style={td} className="text-faint">
                  {s.status === "ended" ? formatRelative(s.endedAt) : formatDateTime(s.createdAt)}
                </td>
                <td style={{ ...td, textAlign: "right" }}>
                  <button className="btn btn-subtle btn-sm" onClick={() => setDetailId(s.id)}>
                    <Icon name="eye" size={14} /> View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detailId && (
        <Modal title="Session record" width={640} onClose={() => setDetailId(null)}>
          <SessionDetail sessionId={detailId} />
        </Modal>
      )}

      {confirmEnd && (
        <Modal title="End this session?" onClose={() => setConfirmEnd(null)}>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 20 }}>
            This will disconnect everyone in <strong>{confirmEnd.title}</strong> immediately. This
            can&apos;t be undone.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost btn-block" onClick={() => setConfirmEnd(null)}>Cancel</button>
            <button className="btn btn-danger btn-block" onClick={() => forceEnd(confirmEnd.id)}>
              <Icon name="phoneOff" size={16} /> End session
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const th: React.CSSProperties = { padding: "12px 16px", fontWeight: 600 };
const td: React.CSSProperties = { padding: "12px 16px" };
