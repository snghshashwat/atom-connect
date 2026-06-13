import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/PublicShell";
import { Icon } from "@/components/Icon";

export default async function ProfilePage() {
  const user = await getSessionUser();

  if (!user) {
    return (
      <PublicShell>
        <div className="aurora" style={{ flex: 1, display: "grid", placeItems: "center", padding: 20 }}>
          <div className="card fade-in" style={{ padding: 36, maxWidth: 420, textAlign: "center" }}>
            <span style={{ color: "var(--accent)", display: "inline-flex", marginBottom: 10 }}>
              <Icon name="user" size={32} />
            </span>
            <h1 style={{ fontSize: 20, marginBottom: 8 }}>You aren&apos;t signed in</h1>
            <p className="text-muted" style={{ fontSize: 14, marginBottom: 22 }}>
              Sign in to see your profile, role, and session history.
            </p>
            <Link href="/login" className="btn btn-primary btn-block">Sign in</Link>
          </div>
        </div>
      </PublicShell>
    );
  }

  const initials = user.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role, color: user.color }}>
      <div style={{ maxWidth: 720 }}>
        <h1 style={{ fontSize: 26, marginBottom: 6 }}>Profile</h1>
        <p className="text-muted" style={{ fontSize: 14, marginBottom: 28 }}>
          Your Atom Connect identity for this device.
        </p>

        <div className="card" style={{ padding: 24, display: "flex", gap: 18, alignItems: "center", marginBottom: 18 }}>
          <span className="avatar" style={{ width: 64, height: 64, background: user.color, fontSize: 22 }}>
            {initials}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 650 }}>{user.name}</div>
            <div className="text-muted" style={{ fontSize: 13.5 }}>{user.email}</div>
            <span className="badge" style={{ marginTop: 8 }}>
              <Icon name="shield" size={12} /> {user.role}
            </span>
          </div>
        </div>

        <div className="card" style={{ padding: 22, marginBottom: 18 }}>
          <h2 style={{ fontSize: 16, marginBottom: 12 }}>Capabilities</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
            <Cap ok label="Create and end support sessions" />
            <Cap ok label="Invite customers by shareable link, email, or WhatsApp" />
            <Cap ok label="Start and stop recordings" />
            <Cap ok={user.role === "admin"} label="View all live sessions across agents (admin)" />
            <Cap ok={user.role === "admin"} label="Force-end any session and reset demo data (admin)" />
          </ul>
        </div>

        <div className="card" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 16, marginBottom: 12 }}>About this build</h2>
          <p className="text-muted" style={{ fontSize: 13.5, lineHeight: 1.6, marginBottom: 14 }}>
            Atom Connect was built for the AtomQuest Hackathon 1.0 Grand Finale.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", fontSize: 13 }}>
            <span className="text-faint">Developer</span><span>Shashwat Singh</span>
            <span className="text-faint">Institute</span><span>Thapar Institute of Engineering and Technology</span>
            <span className="text-faint">Stack</span><span>Next.js · mediasoup SFU · WebSocket signaling</span>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function Cap({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}>
      <span style={{ color: ok ? "var(--success)" : "var(--text-faint)", display: "inline-flex" }}>
        <Icon name={ok ? "check" : "x"} size={16} />
      </span>
      <span style={{ color: ok ? "var(--text)" : "var(--text-faint)" }}>{label}</span>
    </li>
  );
}
