import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { PublicShell } from "@/components/PublicShell";

export default function Forbidden() {
  return (
    <PublicShell>
      <div className="aurora" style={{ flex: 1, display: "grid", placeItems: "center", padding: 20 }}>
        <div className="card fade-in" style={{ padding: 36, maxWidth: 420, textAlign: "center" }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
            <Logo withText={false} size={40} />
          </div>
          <span style={{ color: "var(--warning)", display: "inline-flex", marginBottom: 10 }}>
            <Icon name="shield" size={30} />
          </span>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>Access denied</h1>
          <p className="text-muted" style={{ fontSize: 14, marginBottom: 22, lineHeight: 1.55 }}>
            You don&apos;t have permission to view this page. Customers join sessions through their
            invite link, not the agent console.
          </p>
          <Link href="/" className="btn btn-primary btn-block">
            Back to home
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
