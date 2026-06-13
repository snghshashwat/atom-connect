import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";

const FEATURES = [
  { icon: "video", title: "Server-routed video", body: "Every track flows through your own mediasoup SFU — no peer-to-peer, no third-party video API." },
  { icon: "message", title: "In-call chat & files", body: "Real-time messaging and secure file sharing, persisted to the session record." },
  { icon: "record", title: "Recording", body: "Agents capture the call; recordings are processed and available to download." },
  { icon: "shield", title: "Role-based access", body: "Agents create & control sessions. Customers join by invite only — enforced end to end." },
];

export default async function Home() {
  const user = await getSessionUser();
  return (
    <main className="aurora" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "22px clamp(20px, 5vw, 60px)" }}>
        <Logo />
        <nav style={{ display: "flex", gap: 10 }}>
          {user ? (
            <Link href={user.role === "admin" ? "/admin" : "/dashboard"} className="btn btn-ghost">
              {user.role === "admin" ? "Admin console" : "Dashboard"}
            </Link>
          ) : (
            <Link href="/login" className="btn btn-primary">
              Sign in
            </Link>
          )}
        </nav>
      </header>

      <section
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "40px clamp(20px, 5vw, 60px) 64px",
          gap: 26,
        }}
      >
        <span className="badge" style={{ height: 30, padding: "0 14px" }}>
          <span className="dot dot-live" /> Real-time video support, owned end to end
        </span>
        <h1 style={{ fontSize: "clamp(36px, 6vw, 64px)", lineHeight: 1.04, maxWidth: 900 }}>
          See the problem.
          <br />
          <span style={{ background: "linear-gradient(90deg,#9b8cff,#22d3ee)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
            Solve it on video.
          </span>
        </h1>
        <p className="text-muted" style={{ fontSize: 18, maxWidth: 620, lineHeight: 1.55 }}>
          Atom Connect lets a support agent spin up a video session, share a link, and walk a
          customer through any visual issue — with chat, file sharing, and recording, all running
          on infrastructure you control.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
          <Link href={user ? (user.role === "admin" ? "/admin" : "/dashboard") : "/login"} className="btn btn-primary btn-lg">
            {user ? "Open console" : "Start a session"} <Icon name="arrowRight" size={18} />
          </Link>
          <a href="#features" className="btn btn-ghost btn-lg">
            How it works
          </a>
        </div>
        {!user && (
          <p className="text-faint" style={{ fontSize: 13 }}>
            Demo agent <span className="kbd">maya@atom.dev</span> / <span className="kbd">agent</span> · admin{" "}
            <span className="kbd">admin@atom.dev</span> / <span className="kbd">admin</span>
          </p>
        )}
      </section>

      <section
        id="features"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
          gap: 16,
          padding: "0 clamp(20px, 5vw, 60px) 64px",
          maxWidth: 1120,
          margin: "0 auto",
          width: "100%",
        }}
      >
        {FEATURES.map((f) => (
          <div key={f.title} className="card" style={{ padding: 22 }}>
            <span
              style={{
                display: "inline-flex",
                width: 42,
                height: 42,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                background: "var(--accent-soft)",
                color: "#b6a9ff",
                marginBottom: 14,
              }}
            >
              <Icon name={f.icon} size={20} />
            </span>
            <h3 style={{ fontSize: 16, marginBottom: 6 }}>{f.title}</h3>
            <p className="text-muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              {f.body}
            </p>
          </div>
        ))}
      </section>

      <footer className="text-faint" style={{ textAlign: "center", padding: "0 20px 28px", fontSize: 12.5 }}>
        Built for AtomQuest Hackathon 1.0 — mediasoup SFU · Next.js · WebSocket signaling
      </footer>
    </main>
  );
}
