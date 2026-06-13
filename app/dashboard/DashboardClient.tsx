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
  const [confirmEnd, setConfirmEnd] = useState<SessionSummaryDTO | null>(null);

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
    setConfirmEnd(null);
  }

  const liveSessions = sessions.filter((s) => s.status === "live");
  const otherSessions = sessions.filter((s) => s.status !== "live");
  const liveCount = liveSessions.length;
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
        <div style={{ display: "grid", gap: 22 }}>
          {liveSessions.length > 0 && (
            <section>
              <h2 style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-faint)", marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
                <span className="dot dot-live" /> Live now ({liveSessions.length})
              </h2>
              <div style={{ display: "grid", gap: 12 }}>
                {liveSessions.map((s) => (
                  <SessionRow key={s.id} s={s} highlight inviteUrl={inviteUrl(s)} onDetails={() => setDetailId(s.id)} onEnd={() => setConfirmEnd(s)} onJoin={() => router.push(`/room/${s.id}`)} />
                ))}
              </div>
            </section>
          )}
          {otherSessions.length > 0 && (
            <section>
              {liveSessions.length > 0 && (
                <h2 style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-faint)", marginBottom: 10 }}>
                  History
                </h2>
              )}
              <div style={{ display: "grid", gap: 12 }}>
                {otherSessions.map((s) => (
                  <SessionRow key={s.id} s={s} inviteUrl={inviteUrl(s)} onDetails={() => setDetailId(s.id)} onEnd={() => setConfirmEnd(s)} onJoin={() => router.push(`/room/${s.id}`)} />
                ))}
              </div>
            </section>
          )}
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

      {confirmEnd && (
        <Modal title="End this session?" onClose={() => setConfirmEnd(null)}>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 20 }}>
            This will close <strong>{confirmEnd.title}</strong> and disconnect everyone in the call.
            {confirmEnd.recording?.status === "recording" && " The recording will be processed and made available for download."}
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost btn-block" onClick={() => setConfirmEnd(null)}>Keep open</button>
            <button className="btn btn-danger btn-block" onClick={() => endSession(confirmEnd.id)}>
              <Icon name="phoneOff" size={16} /> End session
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SessionRow({
  s,
  highlight,
  inviteUrl,
  onDetails,
  onEnd,
  onJoin,
}: {
  s: SessionSummaryDTO;
  highlight?: boolean;
  inviteUrl: string;
  onDetails: () => void;
  onEnd: () => void;
  onJoin: () => void;
}) {
  return (
    <div
      className="card"
      style={{
        padding: 18,
        borderColor: highlight ? "var(--accent-ring)" : undefined,
        boxShadow: highlight ? "var(--shadow-glow)" : undefined,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div style={{ minWidth: 220, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
            <h3 style={{ fontSize: 16 }}>{s.title}</h3>
            <SessionStatusBadge status={s.status} />
            {s.recording && <RecordingBadge status={s.recording.status} />}
          </div>
          <p className="text-muted" style={{ fontSize: 13 }}>
            {s.customerLabel ? `${s.customerLabel} · ` : ""}
            {s.activeCount > 0 && s.status === "live"
              ? `${s.activeCount} in call · ${formatDuration(s.durationMs)}`
              : `${s.participantCount} participant${s.participantCount === 1 ? "" : "s"}`}
            {" · "}
            {s.status === "ended"
              ? `${formatDuration(s.durationMs)} · ended ${formatRelative(s.endedAt)}`
              : s.status === "live"
                ? "in progress"
                : `created ${formatRelative(s.createdAt)}`}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {s.status !== "ended" && <CopyButton value={inviteUrl} label="Invite link" />}
          {s.status !== "ended" && s.customerEmail && (
            <SendInviteButton
              sessionId={s.id}
              inviteUrl={inviteUrl}
              channel="email"
              target={s.customerEmail}
            />
          )}
          {s.status !== "ended" && s.customerPhone && (
            <SendInviteButton
              sessionId={s.id}
              inviteUrl={inviteUrl}
              channel="whatsapp"
              target={s.customerPhone}
            />
          )}
          <button className="btn btn-ghost btn-sm" onClick={onDetails}>
            <Icon name="eye" size={15} /> Details
          </button>
          {s.status === "ended" ? (
            s.recording?.status === "ready" && s.recording.hasFile ? (
              <>
                <a className="btn btn-ghost btn-sm" href={`/recordings/${s.recording.id}`}>
                  <Icon name="play" size={15} /> Play
                </a>
                <a className="btn btn-ghost btn-sm" href={`/api/recordings/${s.recording.id}`} download>
                  <Icon name="download" size={15} /> Download {s.recording.format === "mp4" ? ".mp4" : ".webm"}
                </a>
              </>
            ) : null
          ) : (
            <>
              <button className="btn btn-ghost btn-sm" onClick={onEnd}>
                <Icon name="phoneOff" size={15} /> End
              </button>
              <button className="btn btn-primary btn-sm" onClick={onJoin}>
                <Icon name="video" size={15} /> {s.status === "live" ? "Rejoin" : "Join call"}
              </button>
            </>
          )}
        </div>
      </div>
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
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<SessionSummaryDTO | null>(null);
  const [autoSendStatus, setAutoSendStatus] = useState<
    | { state: "idle" }
    | { state: "sending" }
    | { state: "sent"; via?: string; previewUrl?: string }
    | { state: "fallback"; reason?: string }
    | { state: "skipped" }
  >({ state: "idle" });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Please give the session a title");
    setBusy(true);
    setError("");
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, customerLabel, customerEmail, customerPhone }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not create session");
    const session: SessionSummaryDTO = data.session;
    onCreated(session);
    setCreated(session);

    // Auto-send the email invite when we have an address — no button press
    // needed. Falls back to a mailto: URL if no email backend is wired up.
    if (session.customerEmail) {
      const inviteUrl = `${origin}/join/${session.inviteToken}`;
      setAutoSendStatus({ state: "sending" });
      try {
        const r = await fetch(`/api/sessions/${session.id}/send-invite`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel: "email", inviteUrl }),
        });
        const body = await r.json();
        if (body.sent) {
          setAutoSendStatus({ state: "sent", via: body.via, previewUrl: body.previewUrl });
          toast(
            body.via === "ethereal"
              ? `Invite captured by Ethereal (demo) — click "View sent email"`
              : `Invite emailed to ${session.customerEmail}`,
            "success",
          );
        } else {
          setAutoSendStatus({ state: "fallback", reason: body.reason });
          toast(
            body.reason ||
              "No email backend configured — use the Email button to send via your mail client.",
            "info",
          );
        }
      } catch {
        setAutoSendStatus({ state: "fallback", reason: "Network error" });
        toast("Could not auto-send the invite — try the Email button.", "error");
      }
    } else {
      setAutoSendStatus({ state: "skipped" });
    }
  }

  if (created) {
    const url = `${origin}/join/${created.inviteToken}`;
    return (
      <Modal title="Session ready" onClose={onClose} width={520}>
        <p className="text-muted" style={{ fontSize: 14, marginBottom: 14 }}>
          Share this invite link with your customer. They can join from any browser — no account needed.
        </p>
        <label className="label">Invite link</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
          <CopyButton value={url} className="btn btn-ghost" />
        </div>
        <AutoSendNotice status={autoSendStatus} email={created.customerEmail} />
        <SendInviteRow session={created} inviteUrl={url} />
        <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
          <button className="btn btn-ghost btn-block" onClick={onClose}>Close</button>
          <button className="btn btn-primary btn-block" onClick={() => router.push(`/room/${created.id}`)}>
            <Icon name="video" size={16} /> Start call
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="New support session" onClose={onClose} width={520}>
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
        <div style={{ marginBottom: 14 }}>
          <label className="label" htmlFor="customer">Customer name (optional)</label>
          <input
            id="customer"
            className="input"
            value={customerLabel}
            onChange={(e) => setCustomerLabel(e.target.value)}
            placeholder="e.g. Shashwat Singh"
            maxLength={80}
          />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
          <div>
            <label className="label" htmlFor="cust-email">Customer email</label>
            <input
              id="cust-email"
              className="input"
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="customer@example.com"
              maxLength={200}
            />
          </div>
          <div>
            <label className="label" htmlFor="cust-phone">WhatsApp phone</label>
            <input
              id="cust-phone"
              className="input"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+91 98765 43210"
              maxLength={32}
            />
          </div>
        </div>
        <p className="field-hint" style={{ marginBottom: 18 }}>
          Optional. Once the session is created you can hand off the invite link via your own
          email client or WhatsApp — Atom Connect doesn&apos;t run its own mail/SMS engine.
        </p>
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

function AutoSendNotice({
  status,
  email,
}: {
  status:
    | { state: "idle" }
    | { state: "sending" }
    | { state: "sent"; via?: string; previewUrl?: string }
    | { state: "fallback"; reason?: string }
    | { state: "skipped" };
  email?: string;
}) {
  if (status.state === "idle" || status.state === "skipped") return null;
  const base: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 12px",
    borderRadius: 10,
    fontSize: 13,
    marginBottom: 14,
    border: "1px solid var(--border)",
  };
  if (status.state === "sending") {
    return (
      <div style={{ ...base, background: "var(--info-soft)", color: "var(--info)" }}>
        <Icon name="refresh" size={15} className="spin" />
        Sending invite to {email}…
      </div>
    );
  }
  if (status.state === "sent") {
    if (status.via === "ethereal") {
      return (
        <div style={{ ...base, background: "var(--info-soft)", color: "var(--info)", flexWrap: "wrap" }}>
          <Icon name="check" size={15} />
          <span style={{ flex: 1, minWidth: 0 }}>
            Captured by <strong>Ethereal</strong> (demo mode — not delivered to {email}).{" "}
          </span>
          {status.previewUrl && (
            <a
              href={status.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost btn-sm"
              style={{ height: 28 }}
            >
              <Icon name="externalLink" size={14} /> View sent email
            </a>
          )}
        </div>
      );
    }
    return (
      <div style={{ ...base, background: "var(--success-soft)", color: "var(--success)" }}>
        <Icon name="check" size={15} />
        Invite emailed to {email}{status.via ? ` via ${status.via}` : ""}.
      </div>
    );
  }
  return (
    <div style={{ ...base, background: "var(--warning-soft)", color: "var(--warning)" }}>
      <Icon name="alert" size={15} />
      <span>
        Couldn&apos;t auto-send to {email}. {status.reason || "Use the Email button below."}
      </span>
    </div>
  );
}

function SendInviteRow({ session, inviteUrl }: { session: SessionSummaryDTO; inviteUrl: string }) {
  if (!session.customerEmail && !session.customerPhone) return null;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {session.customerEmail && (
        <SendInviteButton
          sessionId={session.id}
          inviteUrl={inviteUrl}
          channel="email"
          target={session.customerEmail}
          label="Email invite"
        />
      )}
      {session.customerPhone && (
        <SendInviteButton
          sessionId={session.id}
          inviteUrl={inviteUrl}
          channel="whatsapp"
          target={session.customerPhone}
          label="WhatsApp invite"
        />
      )}
    </div>
  );
}

function SendInviteButton({
  sessionId,
  inviteUrl,
  channel,
  target,
  label,
}: {
  sessionId: string;
  inviteUrl: string;
  channel: "email" | "whatsapp";
  target: string;
  label?: string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const iconName = channel === "email" ? "mail" : "phone";
  const fallbackLabel = label ?? (channel === "email" ? "Email" : "WhatsApp");
  const title =
    channel === "email" ? `Email ${target}` : `WhatsApp ${target}`;

  async function onClick() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/send-invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, inviteUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Could not send invite", "error");
        return;
      }
      if (data.sent) {
        if (data.via === "ethereal" && data.previewUrl) {
          toast(`Captured by Ethereal — opening preview`, "info");
          window.open(data.previewUrl, "_blank", "noopener,noreferrer");
        } else {
          toast(`Invite emailed to ${target}`, "success");
        }
        return;
      }
      if (data.openUrl) {
        // Pop out the agent's mail client / WhatsApp Web.
        window.open(data.openUrl, "_blank", "noopener,noreferrer");
        toast(
          channel === "email"
            ? "Opened your mail client with the invite"
            : "Opening WhatsApp with the invite",
          "info",
        );
        return;
      }
      toast("Invite ready", "info");
    } catch {
      toast("Network error sending invite", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="btn btn-ghost btn-sm" onClick={onClick} disabled={busy} title={title}>
      {busy ? <Icon name="refresh" size={15} className="spin" /> : <Icon name={iconName} size={15} />}
      {fallbackLabel}
    </button>
  );
}
