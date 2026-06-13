"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { SessionDetail } from "@/components/SessionDetail";
import { RecordingBadge, SessionStatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import type { SessionSummaryDTO } from "@/lib/dto";
import { formatDuration, formatRelative } from "@/lib/format";

export function DashboardClient() {
  const router = useRouter();
  const toast = useToast();
  const [sessions, setSessions] = useState<SessionSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setOrigin(window.location.origin), 0);
    return () => window.clearTimeout(t);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions");
      const data = await res.json();
      if (res.ok) setSessions(data.sessions);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const t = setInterval(load, 5000);
    return () => {
      window.clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function endSession(id: string) {
    const res = await fetch(`/api/sessions/${id}/end`, { method: "POST" });
    if (res.ok) {
      toast("Session ended", "success");
      load();
    } else {
      toast("Could not end session", "error");
    }
  }

  const liveCount = sessions.filter((s) => s.status === "live").length;
  const inviteUrl = (s: SessionSummaryDTO) => `${origin}/join/${s.inviteToken}`;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 22, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 26, marginBottom: 4 }}>Support sessions</h1>
          <p className="text-muted" style={{ fontSize: 14 }}>
            {sessions.length} total · {liveCount} live now
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <Icon name="plus" size={16} /> New session
        </button>
      </div>

      {loading ? (
        <div style={{ display: "grid", gap: 12 }}>
          {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 96 }} />)}
        </div>
      ) : sessions.length === 0 ? (
        <div className="card" style={{ padding: 48, textAlign: "center" }}>
          <span style={{ color: "var(--text-faint)", display: "inline-flex", marginBottom: 12 }}>
            <Icon name="video" size={34} />
          </span>
          <h3 style={{ fontSize: 17, marginBottom: 6 }}>No sessions yet</h3>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 18 }}>
            Create your first support session and share the invite link with a customer.
          </p>
          <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Icon name="plus" size={16} /> New session
          </button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {sessions.map((s) => (
            <div key={s.id} className="card" style={{ padding: 18 }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                <div style={{ minWidth: 220, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                    <h3 style={{ fontSize: 16 }}>{s.title}</h3>
                    <SessionStatusBadge status={s.status} />
                    {s.recording && <RecordingBadge status={s.recording.status} />}
                  </div>
                  <p className="text-muted" style={{ fontSize: 13 }}>
                    {s.customerLabel ? `${s.customerLabel} · ` : ""}
                    {s.participantCount} participant{s.participantCount === 1 ? "" : "s"}
                    {" · "}
                    {s.status === "ended" ? `${formatDuration(s.durationMs)} · ended ${formatRelative(s.endedAt)}` : `created ${formatRelative(s.createdAt)}`}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {s.status !== "ended" && (
                    <CopyButton value={inviteUrl(s)} label="Invite link" />
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={() => setDetailId(s.id)}>
                    <Icon name="eye" size={15} /> Details
                  </button>
                  {s.status === "ended" ? (
                    s.recording?.status === "ready" && s.recording.hasFile ? (
                      <a className="btn btn-ghost btn-sm" href={`/api/recordings/${s.recording.id}`} download>
                        <Icon name="download" size={15} /> Recording
                      </a>
                    ) : null
                  ) : (
                    <>
                      <button className="btn btn-ghost btn-sm" onClick={() => endSession(s.id)}>
                        <Icon name="phoneOff" size={15} /> End
                      </button>
                      <button className="btn btn-primary btn-sm" onClick={() => router.push(`/room/${s.id}`)}>
                        <Icon name="video" size={15} /> Join call
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {createOpen && (
        <CreateSessionModal
          origin={origin}
          onClose={() => setCreateOpen(false)}
          onCreated={(s) => {
            setSessions((prev) => [s, ...prev]);
            toast("Session created", "success");
          }}
        />
      )}

      {detailId && (
        <Modal title="Session record" width={620} onClose={() => setDetailId(null)}>
          <SessionDetail sessionId={detailId} />
        </Modal>
      )}
    </div>
  );
}

function CreateSessionModal({
  origin,
  onClose,
  onCreated,
}: {
  origin: string;
  onClose: () => void;
  onCreated: (s: SessionSummaryDTO) => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<SessionSummaryDTO | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Please give the session a title");
    setBusy(true);
    setError("");
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, customerLabel }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not create session");
    onCreated(data.session);
    setCreated(data.session);
  }

  if (created) {
    const url = `${origin}/join/${created.inviteToken}`;
    return (
      <Modal title="Session ready" onClose={onClose}>
        <p className="text-muted" style={{ fontSize: 14, marginBottom: 14 }}>
          Share this invite link with your customer. They can join from any browser — no account needed.
        </p>
        <label className="label">Invite link</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
          <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
          <CopyButton value={url} className="btn btn-ghost" />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-ghost btn-block" onClick={onClose}>Close</button>
          <button className="btn btn-primary btn-block" onClick={() => router.push(`/room/${created.id}`)}>
            <Icon name="video" size={16} /> Start call
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="New support session" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 14 }}>
          <label className="label" htmlFor="title">Session title</label>
          <input
            id="title"
            className="input"
            value={title}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Router setup — Order #4821"
            maxLength={120}
          />
        </div>
        <div style={{ marginBottom: 18 }}>
          <label className="label" htmlFor="customer">Customer (optional)</label>
          <input
            id="customer"
            className="input"
            value={customerLabel}
            onChange={(e) => setCustomerLabel(e.target.value)}
            placeholder="Customer name or reference"
            maxLength={80}
          />
        </div>
        {error && <div className="field-error" style={{ marginBottom: 12 }}>{error}</div>}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-ghost btn-block" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <Icon name="refresh" size={16} className="spin" /> : <Icon name="plus" size={16} />}
            Create session
          </button>
        </div>
      </form>
    </Modal>
  );
}
