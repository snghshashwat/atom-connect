"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { Footer } from "./Footer";
import { useTheme } from "./ThemeProvider";

export interface ShellUser {
  name: string;
  email: string;
  role: "agent" | "admin";
  color: string;
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { theme, toggle, mounted } = useTheme();
  // Until the ThemeProvider has read the real theme post-hydration, render the
  // toggle with the SSR-stable values so server-rendered HTML matches.
  const themeIcon = mounted ? (theme === "dark" ? "sun" : "moon") : "sun";
  const themeTitle = mounted
    ? theme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode"
    : "Toggle theme";

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const links = [
    { href: "/dashboard", label: "Sessions", icon: "video" },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Operations", icon: "signal" }] : []),
  ];

  const initials = user.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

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
          <nav className="nav-group">
            {links.map((l) => {
              const active = pathname === l.href;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`nav-link${active ? " is-active" : ""}`}
                >
                  <Icon name={l.icon} size={16} />
                  <span className="nav-link-text">{l.label}</span>
                </Link>
              );
            })}
          </nav>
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

          <div ref={menuRef} style={{ position: "relative" }}>
            <button
              className="nav-link"
              onClick={() => setMenuOpen((v) => !v)}
              style={{ paddingLeft: 6, paddingRight: 12 }}
            >
              <span className="avatar" style={{ width: 24, height: 24, background: user.color, fontSize: 11 }}>
                {initials}
              </span>
              <span className="nav-link-text">{user.name.split(" ")[0]}</span>
            </button>
            {menuOpen && (
              <div
                className="card slide-up"
                style={{ position: "absolute", right: 0, top: 46, width: 240, padding: 8, zIndex: 60 }}
              >
                <div style={{ padding: "8px 10px 10px" }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{user.name}</div>
                  <div className="text-faint" style={{ fontSize: 12.5 }}>{user.email}</div>
                  <span className="badge" style={{ marginTop: 8 }}>
                    <Icon name="shield" size={12} /> {user.role}
                  </span>
                </div>
                <hr className="divider" />
                <Link
                  href="/profile"
                  className="btn btn-subtle btn-block"
                  style={{ justifyContent: "flex-start", marginTop: 6 }}
                  onClick={() => setMenuOpen(false)}
                >
                  <Icon name="user" size={16} /> Profile
                </Link>
                <Link
                  href="/settings"
                  className="btn btn-subtle btn-block"
                  style={{ justifyContent: "flex-start" }}
                  onClick={() => setMenuOpen(false)}
                >
                  <Icon name="settings" size={16} /> Settings
                </Link>
                <hr className="divider" />
                <button className="btn btn-subtle btn-block" style={{ justifyContent: "flex-start", marginTop: 6 }} onClick={logout}>
                  <Icon name="logOut" size={16} /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main style={{ flex: 1, width: "100%", maxWidth: 1180, margin: "0 auto", padding: "clamp(20px, 4vw, 40px)" }}>
        {children}
      </main>

      <Footer />
    </div>
  );
}
