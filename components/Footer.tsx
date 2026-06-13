import Link from "next/link";

export function Footer() {
  return (
    <footer className="app-footer">
      <div className="footer-credit">
        <span>
          Built by <strong style={{ color: "var(--text-muted)" }}>Shashwat Singh</strong> · Thapar Institute of Engineering and Technology
        </span>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <Link href="/">Home</Link>
        <Link href="/settings">Settings</Link>
        <Link href="/profile">Profile</Link>
        <span>AtomQuest Hackathon 1.0</span>
      </div>
    </footer>
  );
}
