"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";

interface Preview {
  title: string;
  agentName: string;
  status: "scheduled" | "live" | "ended";
  customerLabel?: string;
}

export function JoinClient({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [nameDirty, setNameDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/rooms/preview?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setLoadError(d.error);
        else {
          setPreview(d.session);
          if (d.session.customerLabel) setName(d.session.customerLabel);
        }
      })
      .catch(() => setLoadError("Could not reach the server."));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Please enter your name");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteToken: token, name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not join this session");
        setBusy(false);
        return;
      }
      sessionStorage.setItem(
        `atom_creds_${data.session.id}`,
        JSON.stringify({ creds: data.you, session: data.session }),
      );
      router.push(`/room/${data.session.id}`);
    } catch {
      setError("Network error. Please try again.");
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div
        className="aurora"
        style={{
          flex: 1,
          display: "grid",
          placeItems: "center",
          padding: "clamp(16px, 4vw, 40px) 20px",
        }}
      >
        <div
          className="fade-in join-grid"
          style={{
            width: "100%",
            maxWidth: 880,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.05fr) minmax(0, 1fr)",
            gap: 18,
            alignItems: "stretch",
          }}
        >
          {/* LEFT — context panel */}
          <aside
            className="card"
            style={{
              padding: 28,
              display: "flex",
              flexDirection: "column",
              gap: 16,
              minHeight: 380,
            }}
          >
            <span className="badge" style={{ alignSelf: "flex-start", height: 28, padding: "0 12px" }}>
              <span className="dot dot-live" /> Live video support
            </span>

            {loadError ? (
              <BadInvite reason={loadError} />
            ) : !preview ? (
              <div className="skeleton" style={{ height: 240, borderRadius: 12 }} />
            ) : preview.status === "ended" ? (
              <EndedNotice title={preview.title} />
            ) : (
              <>
                <div>
                  <p className="text-faint" style={{ fontSize: 12.5, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Support session
                  </p>
                  <h1 style={{ fontSize: 22, lineHeight: 1.25, marginBottom: 8 }}>
                    {preview.title}
                  </h1>
                  <p className="text-muted" style={{ fontSize: 14, lineHeight: 1.55 }}>
                    <strong style={{ color: "var(--text)" }}>{preview.agentName}</strong> has
                    invited you to a private support call. You&apos;ll join from this browser — no
                    download, no account, no app to install.
                  </p>
                </div>

                <div>
                  <p className="text-faint" style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>
                    What you&apos;ll need
                  </p>
                  <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
                    <ContextRow icon="video" text="A working camera and microphone — your browser will ask permission on the next screen." />
                    <ContextRow icon="signal" text="A modern browser (Chrome, Edge, Firefox, or Safari) on Wi-Fi or a stable connection." />
                    <ContextRow icon="shield" text="A quiet, well-lit spot. The call is private to you and the support agent." />
                  </ul>
                </div>

                <div>
                  <p className="text-faint" style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>
                    What happens next
                  </p>
                  <ol style={{ paddingLeft: 18, margin: 0, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.6 }}>
                    <li>Enter your name on the right and continue.</li>
                    <li>Allow camera &amp; microphone access in the browser prompt.</li>
                    <li>The agent will appear when they&apos;re ready. You can mute, turn off video, or chat at any time.</li>
                  </ol>
                </div>
              </>
            )}
          </aside>

          {/* RIGHT — join form */}
          <section
            className="card"
            style={{
              padding: 28,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              minHeight: 380,
            }}
          >
            {loadError || (preview && preview.status === "ended") ? (
              <div style={{ textAlign: "center" }}>
                <span style={{ color: "var(--text-faint)", display: "inline-flex", marginBottom: 12 }}>
                  <Icon name="alert" size={26} />
                </span>
                <h2 style={{ fontSize: 17, marginBottom: 6 }}>Can&apos;t join right now</h2>
                <p className="text-muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>
                  Please contact the agent who shared this link and ask them to start a new
                  session.
                </p>
              </div>
            ) : !preview ? (
              <div className="skeleton" style={{ height: 200, borderRadius: 12 }} />
            ) : (
              <form onSubmit={submit}>
                <h2 style={{ fontSize: 18, marginBottom: 4 }}>Join the call</h2>
                <p className="text-muted" style={{ fontSize: 13.5, marginBottom: 20, lineHeight: 1.5 }}>
                  Tell us who&apos;s joining. {preview.agentName.split(" ")[0]} will see this name
                  in the call.
                </p>

                <label className="label" htmlFor="name">Your name</label>
                <input
                  id="name"
                  className="input"
                  value={name}
                  autoFocus
                  onChange={(e) => { setName(e.target.value); setNameDirty(true); }}
                  placeholder="e.g. Karthik N."
                  maxLength={60}
                  style={{ marginBottom: 6 }}
                />
                {preview.customerLabel && !nameDirty && (
                  <p className="field-hint" style={{ marginBottom: 14 }}>
                    Pre-filled from your invite — edit if you&apos;d like.
                  </p>
                )}
                {!preview.customerLabel && <div style={{ height: 8 }} />}

                {error && <div className="field-error" style={{ marginBottom: 12 }}>{error}</div>}

                <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
                  {busy ? <Icon name="refresh" size={18} className="spin" /> : <Icon name="video" size={18} />}
                  {busy ? "Joining…" : "Allow camera & continue"}
                </button>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 18, color: "var(--text-faint)", fontSize: 12.5 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Icon name="shield" size={13} /> Private to you and {preview.agentName.split(" ")[0]}
                  </span>
                  <span>·</span>
                  <span>Status: <strong style={{ color: "var(--text-muted)" }}>{preview.status === "live" ? "Agent is in the call" : "Waiting for agent"}</strong></span>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </PublicShell>
  );
}

function ContextRow({ icon, text }: { icon: string; text: string }) {
  return (
    <li style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.5 }}>
      <span style={{
        width: 28, height: 28, borderRadius: 8,
        background: "var(--accent-soft)", color: "var(--accent)",
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        flex: "none", marginTop: 1,
      }}>
        <Icon name={icon} size={14} />
      </span>
      <span>{text}</span>
    </li>
  );
}

function BadInvite({ reason }: { reason: string }) {
  return (
    <div>
      <span style={{ color: "var(--warning)", display: "inline-flex", marginBottom: 10 }}>
        <Icon name="alert" size={28} />
      </span>
      <h1 style={{ fontSize: 20, marginBottom: 8 }}>Invite not valid</h1>
      <p className="text-muted" style={{ fontSize: 14, lineHeight: 1.55 }}>{reason}</p>
      <p className="text-faint" style={{ fontSize: 12.5, marginTop: 14 }}>
        If the agent shared a new link recently, try that one instead.
      </p>
    </div>
  );
}

function EndedNotice({ title }: { title: string }) {
  return (
    <div>
      <span style={{ color: "var(--text-faint)", display: "inline-flex", marginBottom: 10 }}>
        <Icon name="clock" size={28} />
      </span>
      <h1 style={{ fontSize: 20, marginBottom: 8 }}>{title}</h1>
      <p className="text-muted" style={{ fontSize: 14, lineHeight: 1.55 }}>
        This session has already ended. If you still need help, reply to the agent who sent
        this invite and ask them to start a new one — it only takes a second.
      </p>
    </div>
  );
}
