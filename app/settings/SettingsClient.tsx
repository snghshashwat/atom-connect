"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/components/ThemeProvider";

const NOTIF_KEY = "atom-notify";
const SOUND_KEY = "atom-sound";

export function SettingsClient() {
  const { theme, setTheme } = useTheme();
  const [notify, setNotify] = useState(() => {
    if (typeof window === "undefined") return true;
    try { const v = localStorage.getItem(NOTIF_KEY); return v === null ? true : v === "1"; } catch { return true; }
  });
  const [sound, setSound] = useState(() => {
    if (typeof window === "undefined") return true;
    try { const v = localStorage.getItem(SOUND_KEY); return v === null ? true : v === "1"; } catch { return true; }
  });

  function update(setter: (v: boolean) => void, key: string, value: boolean) {
    setter(value);
    try { localStorage.setItem(key, value ? "1" : "0"); } catch { /* ignore */ }
  }

  return (
    <div>
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>Settings</h1>
      <p className="text-muted" style={{ fontSize: 14, marginBottom: 28 }}>
        Customize how Atom Connect looks and behaves in this browser.
      </p>

      <div className="card" style={{ padding: 22, marginBottom: 18 }}>
        <h2 style={{ fontSize: 16, marginBottom: 6 }}>Appearance</h2>
        <p className="text-muted" style={{ fontSize: 13, marginBottom: 16 }}>Choose between dark and light mode. The choice is remembered on this device.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn ${theme === "dark" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setTheme("dark")}
          >
            <Icon name="moon" size={16} /> Dark
          </button>
          <button
            type="button"
            className={`btn ${theme === "light" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setTheme("light")}
          >
            <Icon name="sun" size={16} /> Light
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 22, marginBottom: 18 }}>
        <h2 style={{ fontSize: 16, marginBottom: 6 }}>Notifications</h2>
        <p className="text-muted" style={{ fontSize: 13, marginBottom: 16 }}>
          Browser notifications and chat sounds while you are in a call.
        </p>
        <ToggleRow
          label="In-call notifications"
          hint="Banner toasts when participants join, leave, share files, or send chat."
          checked={notify}
          onChange={(v) => update(setNotify, NOTIF_KEY, v)}
        />
        <hr className="divider" style={{ margin: "14px 0" }} />
        <ToggleRow
          label="Sound effects"
          hint="Play a short chime on new chat messages."
          checked={sound}
          onChange={(v) => update(setSound, SOUND_KEY, v)}
        />
      </div>

      <div className="card" style={{ padding: 22, marginBottom: 18 }}>
        <h2 style={{ fontSize: 16, marginBottom: 6 }}>Media routing</h2>
        <p className="text-muted" style={{ fontSize: 13, marginBottom: 16 }}>
          Atom Connect runs its own mediasoup SFU. Every audio and video track flows through your
          server — no third-party hosted video API is in the path.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 16px", fontSize: 13 }}>
          <span className="text-faint">Transport</span><span>WebRTC over UDP/TCP via mediasoup SFU</span>
          <span className="text-faint">Signaling</span><span>WebSocket on the same Node process</span>
          <span className="text-faint">Recording</span><span>Composite WebM, encoded in the agent browser</span>
        </div>
      </div>

      <div className="card" style={{ padding: 22 }}>
        <h2 style={{ fontSize: 16, marginBottom: 6 }}>About</h2>
        <p className="text-muted" style={{ fontSize: 13.5, lineHeight: 1.6 }}>
          Atom Connect — Real-Time Video Support Platform. Built for AtomQuest Hackathon 1.0
          Grand Finale by <strong style={{ color: "var(--text)" }}>Shashwat Singh</strong>,
          Thapar Institute of Engineering and Technology.
        </p>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{label}</div>
        <div className="text-faint" style={{ fontSize: 12.5 }}>{hint}</div>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          background: checked ? "var(--accent)" : "var(--surface-3)",
          border: "1px solid var(--border)",
          position: "relative",
          cursor: "pointer",
          flex: "none",
          transition: "background 140ms ease",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: checked ? 20 : 2,
            width: 20,
            height: 20,
            borderRadius: 999,
            background: "#fff",
            boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
            transition: "left 140ms ease",
          }}
        />
      </button>
    </div>
  );
}
