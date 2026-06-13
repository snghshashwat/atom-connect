// Server-side email sender for invites. Two free backends are supported, in
// priority order:
//
//   1. Resend (https://resend.com) — 3,000 emails/month free. One HTTP call,
//      no Node deps. Use this when you have a domain you can verify.
//
//   2. SMTP via nodemailer — works with any SMTP server. The simplest free
//      setup is Gmail with a 16-character App Password (Google Account →
//      Security → 2-Step Verification → App passwords). Gmail's free tier
//      allows ~500 emails/day, plenty for a hackathon demo. Outlook/Brevo/
//      Mailtrap/etc all work too — they're all SMTP.
//
// If neither is configured the caller is expected to fall back to a mailto:
// link so nothing breaks in dev.
//
// Env vars
//   RESEND_API_KEY        — enables Resend
//   RESEND_FROM           — verified Resend sender (optional)
//   SMTP_HOST             — enables SMTP
//   SMTP_PORT             — default 587
//   SMTP_USER             — SMTP username (Gmail address for Gmail)
//   SMTP_PASS             — SMTP password / app password
//   SMTP_FROM             — From: header, e.g. "Atom Connect <you@gmail.com>"
//   SMTP_SECURE           — "1" to force TLS-on-connect (port 465 style)

import nodemailer from "nodemailer";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendResult {
  sent: boolean;
  reason?: string;
  id?: string;
  via?: "resend" | "smtp" | "ethereal";
  /** Populated by the Ethereal backend — the captured email's preview page. */
  previewUrl?: string;
}

export function resendEnabled(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export function smtpEnabled(): boolean {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
  );
}

export function etherealEnabled(): boolean {
  // Explicit opt-out always wins.
  if (process.env.ENABLE_ETHEREAL === "0") return false;
  // Explicit opt-in.
  if (process.env.ENABLE_ETHEREAL === "1") return true;
  // Dev-mode default: when no real backend is configured, fall back to
  // Ethereal so the auto-send demo "just works" without any signup. In
  // production we never auto-enable it (customers expect real delivery).
  if (process.env.NODE_ENV === "production") return false;
  return !resendEnabled() && !smtpEnabled();
}

/** True when SOME backend (Resend, SMTP, or Ethereal demo) is wired up. */
export function emailServerEnabled(): boolean {
  return resendEnabled() || smtpEnabled() || etherealEnabled();
}

export function describeEmailBackend(): string {
  if (resendEnabled()) return "Resend";
  if (smtpEnabled()) return `SMTP (${process.env.SMTP_HOST})`;
  if (etherealEnabled()) return "Ethereal (demo / no real delivery)";
  return "no email backend configured";
}

/** Try each configured backend in turn until one succeeds. */
export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  if (resendEnabled()) {
    const r = await sendViaResend(msg);
    if (r.sent) return r;
    if (!smtpEnabled() && !etherealEnabled()) return r;
  }
  if (smtpEnabled()) {
    const r = await sendViaSmtp(msg);
    if (r.sent) return r;
    if (!etherealEnabled()) return r;
  }
  if (etherealEnabled()) return sendViaEthereal(msg);
  return { sent: false, reason: "No email backend configured" };
}

// ---------------------------------------------------------------------------
// Resend
// ---------------------------------------------------------------------------

async function sendViaResend(msg: EmailMessage): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY!;
  const from = process.env.RESEND_FROM || "Atom Connect <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      }),
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) detail = body.message;
      } catch {
        /* ignore */
      }
      return { sent: false, reason: `Resend rejected: ${detail}`, via: "resend" };
    }
    const data = (await res.json()) as { id?: string };
    return { sent: true, id: data.id, via: "resend" };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "Network error talking to Resend",
      via: "resend",
    };
  }
}

// ---------------------------------------------------------------------------
// SMTP (nodemailer)
// ---------------------------------------------------------------------------

// A single transporter is reused across requests. Anchored on globalThis so
// the route handler module graph and the custom server share one pool.
const g = globalThis as unknown as {
  __atomSmtp?: nodemailer.Transporter;
  __atomEthereal?: { transport: nodemailer.Transporter; user: string };
  __atomEtherealPromise?: Promise<{ transport: nodemailer.Transporter; user: string }>;
};

function getSmtpTransport(): nodemailer.Transporter {
  if (g.__atomSmtp) return g.__atomSmtp;
  const port = Number(process.env.SMTP_PORT || 587);
  g.__atomSmtp = nodemailer.createTransport({
    host: process.env.SMTP_HOST!,
    port,
    secure: process.env.SMTP_SECURE === "1" || port === 465,
    auth: {
      user: process.env.SMTP_USER!,
      pass: process.env.SMTP_PASS!,
    },
  });
  return g.__atomSmtp;
}

async function sendViaSmtp(msg: EmailMessage): Promise<SendResult> {
  try {
    const from = process.env.SMTP_FROM || process.env.SMTP_USER!;
    const info = await getSmtpTransport().sendMail({
      from,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    });
    return { sent: true, id: info.messageId, via: "smtp" };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "SMTP send failed",
      via: "smtp",
    };
  }
}

// ---------------------------------------------------------------------------
// Ethereal Email — zero-setup demo backend.
//
// ethereal.email is run by the nodemailer maintainers (MIT). It generates a
// random SMTP account on demand, captures every email we send, and gives us
// a public preview URL where the captured email is rendered as the real
// recipient would see it. Real SMTP transport — no fake transport here — but
// emails are sandboxed at Ethereal instead of being delivered to the actual
// inbox.
//
// Perfect for "the user wants to see emails fly without signing up for
// anything". Set ENABLE_ETHEREAL=1 and the dashboard surfaces the preview
// URL on every send.
// ---------------------------------------------------------------------------

async function getEtherealTransport(): Promise<{
  transport: nodemailer.Transporter;
  user: string;
}> {
  if (g.__atomEthereal) return g.__atomEthereal;
  if (!g.__atomEtherealPromise) {
    g.__atomEtherealPromise = (async () => {
      const account = await nodemailer.createTestAccount();
      const transport = nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: { user: account.user, pass: account.pass },
      });
      const value = { transport, user: account.user };
      g.__atomEthereal = value;
      return value;
    })();
  }
  return g.__atomEtherealPromise;
}

async function sendViaEthereal(msg: EmailMessage): Promise<SendResult> {
  try {
    const { transport, user } = await getEtherealTransport();
    const info = await transport.sendMail({
      from: process.env.SMTP_FROM || `Atom Connect <${user}>`,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    });
    const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;
    return {
      sent: true,
      id: info.messageId,
      via: "ethereal",
      previewUrl: previewUrl || undefined,
    };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "Ethereal send failed",
      via: "ethereal",
    };
  }
}
