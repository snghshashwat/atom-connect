"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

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
      <header
        className="glass"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          borderRadius: 0,
          borderLeft: "none",
          borderRight: "none",
          borderTop: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 clamp(16px, 4vw, 40px)",
          height: 62,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          <Link href="/dashboard"><Logo /></Link>
          <nav style={{ display: "flex", gap: 4 }}>
            {links.map((l) => {
              const active = pathname === l.href;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className="btn btn-subtle"
                  style={{
                    height: 36,
                    color: active ? "var(--text)" : "var(--text-muted)",
                    background: active ? "rgba(255,255,255,0.06)" : "transparent",
                  }}
                >
                  <Icon name={l.icon} size={16} /> {l.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div ref={menuRef} style={{ position: "relative" }}>
          <button
            className="btn btn-ghost"
            onClick={() => setMenuOpen((v) => !v)}
            style={{ paddingLeft: 6 }}
          >
            <span className="avatar" style={{ width: 26, height: 26, background: user.color, fontSize: 11 }}>
              {initials}
            </span>
            <span style={{ fontSize: 13 }}>{user.name.split(" ")[0]}</span>
          </button>
          {menuOpen && (
            <div
              className="card slide-up"
              style={{ position: "absolute", right: 0, top: 46, width: 230, padding: 8, zIndex: 60 }}
            >
              <div style={{ padding: "8px 10px 10px" }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{user.name}</div>
                <div className="text-faint" style={{ fontSize: 12.5 }}>{user.email}</div>
                <span className="badge" style={{ marginTop: 8 }}>
                  <Icon name="shield" size={12} /> {user.role}
                </span>
              </div>
              <hr className="divider" />
              <button className="btn btn-subtle btn-block" style={{ justifyContent: "flex-start", marginTop: 6 }} onClick={logout}>
                <Icon name="logOut" size={16} /> Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      <main style={{ flex: 1, width: "100%", maxWidth: 1180, margin: "0 auto", padding: "clamp(20px, 4vw, 40px)" }}>
        {children}
      </main>
    </div>
  );
}
