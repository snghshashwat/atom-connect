import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import * as svc from "@/lib/sessions";
import { formatDateTime, formatDuration } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function RecordingPlayerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const rec = svc.getRecording(id);
  const session = rec ? svc.getSession(rec.sessionId) : undefined;
  const canAccess = rec && session && svc.userCanAccessSession(user, session);

  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role, color: user.color }}>
      {!canAccess || !rec || !session ? (
        <div className="card" style={{ padding: 32, textAlign: "center" }}>
          <span style={{ color: "var(--warning)", display: "inline-flex", marginBottom: 10 }}>
            <Icon name="alert" size={28} />
          </span>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Recording not found</h1>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 18 }}>
            The recording may have been removed or you don&apos;t have access to it.
          </p>
          <Link href="/dashboard" className="btn btn-primary">Back to dashboard</Link>
        </div>
      ) : rec.status !== "ready" || !rec.storedName ? (
        <div className="card" style={{ padding: 32, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Recording {rec.status}</h1>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 18 }}>
            This recording isn&apos;t available yet. Status: <strong>{rec.status}</strong>.
          </p>
          <Link href="/dashboard" className="btn btn-primary">Back to dashboard</Link>
        </div>
      ) : (
        <div style={{ maxWidth: 920 }}>
          <div style={{ marginBottom: 16, display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h1 style={{ fontSize: 22 }}>{session.title}</h1>
              <p className="text-muted" style={{ fontSize: 13 }}>
                Recorded by {rec.startedByName} · started {formatDateTime(rec.startedAt)}
                {rec.durationMs ? ` · ${formatDuration(rec.durationMs)}` : ""}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <a className="btn btn-primary" href={`/api/recordings/${rec.id}`} download>
                <Icon name="download" size={16} /> Download {rec.storedName?.endsWith(".mp4") ? ".mp4" : ".webm"}
              </a>
              <Link className="btn btn-ghost" href="/dashboard">
                <Icon name="arrowLeft" size={16} /> Sessions
              </Link>
            </div>
          </div>
          <div
            className="card"
            style={{ padding: 8, background: "var(--bg-2)" }}
          >
            <video
              controls
              playsInline
              preload="metadata"
              style={{ width: "100%", display: "block", borderRadius: 10, background: "#000", aspectRatio: "16 / 9" }}
              src={`/api/recordings/${rec.id}?inline=1`}
            />
          </div>
          <p className="text-faint" style={{ fontSize: 12.5, marginTop: 12 }}>
            {rec.storedName?.endsWith(".mp4")
              ? "MP4 (H.264 + AAC) — plays in QuickTime, Windows Media Player, VLC, and on iOS / Android out of the box."
              : "WebM plays here in the browser. The server is transcoding to MP4 in the background; refresh in a moment for a file that plays everywhere."}
          </p>
        </div>
      )}
    </AppShell>
  );
}
