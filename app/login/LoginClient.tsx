"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { PublicShell } from "@/components/PublicShell";

const DEMO = [
  { label: "Agent — Maya", email: "maya@atom.dev", password: "agent", role: "Agent" },
  { label: "Agent — Dev", email: "dev@atom.dev", password: "agent", role: "Agent" },
  { label: "Admin — Ops", email: "admin@atom.dev", password: "admin", role: "Admin" },
];

export function LoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent, creds?: { email: string; password: string }) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = creds ?? { email, password };
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        setBusy(false);
        return;
      }
      router.push(data.user.role === "admin" ? "/admin" : "/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Is the server running?");
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="aurora" style={{ flex: 1, display: "grid", placeItems: "center", padding: 20 }}>
      <div className="card fade-in" style={{ padding: 34, width: "100%", maxWidth: 410 }}>
        <div style={{ marginBottom: 22 }}>
          <Logo />
        </div>
        <h1 style={{ fontSize: 22, marginBottom: 6 }}>Agent sign in</h1>
        <p className="text-muted" style={{ fontSize: 13.5, marginBottom: 22 }}>
          Sign in to create and run support sessions. Customers don&apos;t need an account — they
          join via invite link.
        </p>

        <form onSubmit={(e) => submit(e)}>
          <div style={{ marginBottom: 14 }}>
            <label className="label" htmlFor="email">Email</label>
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@atom.dev"
              required
            />
          </div>
          <div style={{ marginBottom: 18 }}>
            <label className="label" htmlFor="password">Password</label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              required
            />
          </div>
          {error && (
            <div className="field-error" style={{ marginBottom: 14, display: "flex", gap: 6, alignItems: "center" }}>
              <Icon name="alert" size={15} /> {error}
            </div>
          )}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <Icon name="refresh" size={16} className="spin" /> : <Icon name="arrowRight" size={16} />}
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "20px 0 14px" }}>
          <hr className="divider" style={{ flex: 1 }} />
          <span className="text-faint" style={{ fontSize: 12 }}>or use a demo account</span>
          <hr className="divider" style={{ flex: 1 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {DEMO.map((d) => (
            <button
              key={d.email}
              className="btn btn-ghost"
              style={{ justifyContent: "space-between" }}
              disabled={busy}
              onClick={(e) => submit(e, { email: d.email, password: d.password })}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <Icon name="user" size={15} /> {d.label}
              </span>
              <span className="badge">{d.role}</span>
            </button>
          ))}
        </div>
      </div>
      </div>
    </PublicShell>
  );
}
