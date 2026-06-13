"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";

interface Preview {
  title: string;
  agentName: string;
  status: "scheduled" | "live" | "ended";
}

export function JoinClient({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/rooms/preview?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setLoadError(d.error);
        else setPreview(d.session);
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
    <main className="aurora" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="card fade-in" style={{ padding: 34, width: "100%", maxWidth: 420 }}>
        <div style={{ marginBottom: 20 }}>
          <Logo />
        </div>

        {loadError ? (
          <>
            <span style={{ color: "var(--warning)", display: "inline-flex", marginBottom: 10 }}>
              <Icon name="alert" size={28} />
            </span>
            <h1 style={{ fontSize: 20, marginBottom: 8 }}>Invite not valid</h1>
            <p className="text-muted" style={{ fontSize: 14 }}>{loadError}</p>
          </>
        ) : !preview ? (
          <div className="skeleton" style={{ height: 120 }} />
        ) : preview.status === "ended" ? (
          <>
            <h1 style={{ fontSize: 20, marginBottom: 8 }}>{preview.title}</h1>
            <p className="text-muted" style={{ fontSize: 14 }}>This session has already ended.</p>
          </>
        ) : (
          <>
            <span className="badge badge-scheduled" style={{ marginBottom: 12 }}>
              <Icon name="video" size={13} /> Video support session
            </span>
            <h1 style={{ fontSize: 21, marginBottom: 6 }}>{preview.title}</h1>
            <p className="text-muted" style={{ fontSize: 14, marginBottom: 22 }}>
              {preview.agentName} invited you to join. Enter your name to continue — we&apos;ll check
              your camera and mic on the next screen.
            </p>
            <form onSubmit={submit}>
              <label className="label" htmlFor="name">Your name</label>
              <input
                id="name"
                className="input"
                value={name}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Karthik N."
                maxLength={60}
                style={{ marginBottom: 16 }}
              />
              {error && <div className="field-error" style={{ marginBottom: 12 }}>{error}</div>}
              <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
                {busy ? <Icon name="refresh" size={18} className="spin" /> : <Icon name="arrowRight" size={18} />}
                {busy ? "Joining…" : "Continue"}
              </button>
            </form>
            <p className="text-faint" style={{ fontSize: 12, marginTop: 14, display: "flex", gap: 6, alignItems: "center", justifyContent: "center" }}>
              <Icon name="shield" size={13} /> No download or sign-up required.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
