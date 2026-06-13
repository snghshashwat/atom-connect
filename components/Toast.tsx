"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { Icon } from "./Icon";

type ToastKind = "success" | "error" | "info";
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const ToastCtx = createContext<(message: string, kind?: ToastKind) => void>(() => {});

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((message: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        style={{
          position: "fixed",
          bottom: 20,
          right: 20,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          zIndex: 1000,
          maxWidth: "min(92vw, 380px)",
        }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="glass slide-up"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "12px 14px",
              borderRadius: 12,
              borderColor:
                t.kind === "error"
                  ? "rgba(251,87,116,0.4)"
                  : t.kind === "success"
                    ? "rgba(52,211,153,0.4)"
                    : "var(--border)",
            }}
          >
            <span
              style={{
                color:
                  t.kind === "error"
                    ? "var(--danger)"
                    : t.kind === "success"
                      ? "var(--success)"
                      : "var(--accent-2)",
                display: "inline-flex",
              }}
            >
              <Icon name={t.kind === "error" ? "alert" : t.kind === "success" ? "check" : "sparkles"} size={18} />
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 500 }}>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
