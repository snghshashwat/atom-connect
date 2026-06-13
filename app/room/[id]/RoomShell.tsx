"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { ToastProvider } from "@/components/Toast";
import { CallStage } from "./CallStage";
import { Lobby } from "./Lobby";

export interface Creds {
  participantId: string;
  rejoinToken: string;
  role: "agent" | "admin" | "customer";
  name: string;
}
export interface RoomSessionInfo {
  id: string;
  title: string;
  status: "scheduled" | "live" | "ended";
  agentName: string;
  customerLabel?: string;
}

type Phase = "resolving" | "lobby" | "live" | "error";

const credsKey = (id: string) => `atom_creds_${id}`;

export function RoomShell({ sessionId }: { sessionId: string }) {
  const [phase, setPhase] = useState<Phase>("resolving");
  const [creds, setCreds] = useState<Creds | null>(null);
  const [session, setSession] = useState<RoomSessionInfo | null>(null);
  const [error, setError] = useState("");
  const [joinPayload, setJoinPayload] = useState<{ stream: MediaStream; micOn: boolean; camOn: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Reuse credentials minted earlier (e.g. by the customer join page or a
      // previous tab load) so a refresh re-enters seamlessly.
      const stored = sessionStorage.getItem(credsKey(sessionId));
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed.creds && parsed.session) {
            setCreds(parsed.creds);
            setSession(parsed.session);
            setPhase("lobby");
            return;
          }
        } catch {
          /* fall through to mint */
        }
      }
      // Otherwise mint via the agent/admin cookie path.
      try {
        const res = await fetch("/api/rooms/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const data = await res.json();
        if (!alive) return;
        if (!res.ok) {
          setError(
            res.status === 403 || res.status === 404
              ? "You need an invite link to join this session."
              : data.error || "Could not join this session.",
          );
          setPhase("error");
          return;
        }
        const c: Creds = data.you;
        sessionStorage.setItem(credsKey(sessionId), JSON.stringify({ creds: c, session: data.session }));
        setCreds(c);
        setSession(data.session);
        setPhase("lobby");
      } catch {
        if (alive) {
          setError("Could not reach the server.");
          setPhase("error");
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [sessionId]);

  if (phase === "resolving") {
    return (
      <Centered>
        <Icon name="refresh" size={26} className="spin" />
        <p className="text-muted" style={{ marginTop: 12 }}>Preparing your session…</p>
      </Centered>
    );
  }

  if (phase === "error") {
    return (
      <Centered>
        <div className="card" style={{ padding: 32, maxWidth: 420, textAlign: "center" }}>
          <span style={{ color: "var(--warning)", display: "inline-flex", marginBottom: 12 }}>
            <Icon name="alert" size={30} />
          </span>
          <h2 style={{ fontSize: 19, marginBottom: 8 }}>Can&apos;t join this session</h2>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 20 }}>{error}</p>
          <Link href="/" className="btn btn-primary btn-block">Back to home</Link>
        </div>
      </Centered>
    );
  }

  if (phase === "lobby" && creds && session) {
    return (
      <Lobby
        session={session}
        creds={creds}
        onJoin={(payload) => {
          setJoinPayload(payload);
          setPhase("live");
        }}
      />
    );
  }

  if (phase === "live" && creds && session && joinPayload) {
    return (
      <ToastProvider>
        <CallStage
          sessionId={sessionId}
          creds={creds}
          initialSession={session}
          stream={joinPayload.stream}
          initialMicOn={joinPayload.micOn}
          initialCamOn={joinPayload.camOn}
        />
      </ToastProvider>
    );
  }

  return null;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="aurora" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20 }}>
      <div style={{ position: "absolute", top: 22, left: 24 }}>
        <Logo />
      </div>
      <div style={{ textAlign: "center" }}>{children}</div>
    </main>
  );
}
