"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { Footer } from "./Footer";
import { useTheme } from "./ThemeProvider";

/** Top navigation + footer used by pages where the user may not be signed in
 * (landing, login, join, forbidden). Always exposes Home / Settings / Profile
 * / Back so navigation is consistent everywhere. */
export function PublicShell({
  children,
  signedIn,
}: {
  children: React.ReactNode;
  signedIn?: { name: string; role: "agent" | "admin" } | null;
}) {
  const router = useRouter();
  const { theme, toggle, mounted } = useTheme();
  const themeIcon = mounted ? (theme === "dark" ? "sun" : "moon") : "sun";
  const themeTitle = mounted
    ? theme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode"
    : "Toggle theme";

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <header className="glass app-nav">
        <div className="nav-group nav-group--start">
          <button
            className="nav-btn"
            aria-label="Back"
            title="Back"
            onClick={() => router.back()}
          >
            <Icon name="arrowLeft" size={16} />
          </button>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center" }}><Logo /></Link>
        </div>
        <div className="nav-group">
          <Link className="nav-btn" aria-label="Home" title="Home" href="/">
            <Icon name="home" size={16} />
          </Link>
          <Link className="nav-btn" aria-label="Settings" title="Settings" href="/settings">
            <Icon name="settings" size={16} />
          </Link>
          <Link className="nav-btn" aria-label="Profile" title="Profile" href="/profile">
            <Icon name="user" size={16} />
          </Link>
          <button
            className="nav-btn"
            aria-label="Toggle theme"
            title={themeTitle}
            onClick={toggle}
            suppressHydrationWarning
          >
            <Icon name={themeIcon} size={16} />
          </button>
          <span className="nav-divider" aria-hidden="true" />
          {signedIn ? (
            <Link href={signedIn.role === "admin" ? "/admin" : "/dashboard"} className="btn btn-ghost" style={{ height: 36 }}>
              Dashboard <Icon name="arrowRight" size={14} />
            </Link>
          ) : (
            <Link href="/login" className="btn btn-primary" style={{ height: 36 }}>
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column" }}>{children}</main>

      <Footer />
    </div>
  );
}
