// Invite content + deep links.
//
// We keep the *content* of the invite (subject, plain-text body, html body)
// in this one place so the same wording is used whether the agent:
//   - opens their mail client via a mailto: deep link,
//   - opens WhatsApp Web via a https://wa.me/ deep link, or
//   - has us send the email server-side via Resend.

export interface InviteContext {
  sessionTitle: string;
  agentName: string;
  customerName?: string;
  inviteUrl: string;
}

// ---------------------------------------------------------------------------
// Plain text (used by mailto: and as the Resend `text` fallback)
// ---------------------------------------------------------------------------

export function buildInviteSubject(ctx: InviteContext): string {
  return `Your support session with ${ctx.agentName} — ${ctx.sessionTitle}`;
}

export function buildInviteText(ctx: InviteContext): string {
  const first = ctx.customerName ? ctx.customerName.split(" ")[0] : undefined;
  const greeting = first ? `Hi ${first},` : "Hi there,";
  return [
    greeting,
    "",
    `${ctx.agentName} from Atom Connect is ready to help you over a quick video call.`,
    "",
    `Session: ${ctx.sessionTitle}`,
    "",
    "Join the call from any modern browser — no install, no account:",
    ctx.inviteUrl,
    "",
    "Before you join:",
    "  • Check your camera and microphone are working.",
    "  • Find a quiet, well-lit spot.",
    "  • Open the link on the device that has the camera you want to use.",
    "",
    `If you can't open the link, copy and paste it into your browser, or reply to this message and ${ctx.agentName.split(" ")[0]} will help.`,
    "",
    "See you soon!",
    "— Atom Connect",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// WhatsApp text — shorter, single message, with the link last so it previews
// ---------------------------------------------------------------------------

export function buildWhatsAppText(ctx: InviteContext): string {
  const first = ctx.customerName ? ctx.customerName.split(" ")[0] : undefined;
  const greeting = first ? `Hi ${first}!` : "Hi!";
  return (
    `${greeting} ${ctx.agentName} here from Atom Connect.\n\n` +
    `I'm ready for your support session: *${ctx.sessionTitle}*.\n\n` +
    `Tap the link below to join — works in any browser, no app needed:\n${ctx.inviteUrl}\n\n` +
    "Please make sure your camera and mic are ready. See you in a sec!"
  );
}

// ---------------------------------------------------------------------------
// HTML body (used by Resend when server-side sending is enabled)
// ---------------------------------------------------------------------------

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildInviteHtml(ctx: InviteContext): string {
  const first = ctx.customerName ? ctx.customerName.split(" ")[0] : undefined;
  const greeting = first ? `Hi ${escapeHtml(first)},` : "Hi there,";
  const title = escapeHtml(ctx.sessionTitle);
  const agent = escapeHtml(ctx.agentName);
  const url = escapeHtml(ctx.inviteUrl);
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:#f4f5fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14172b;">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
    <div style="background:#ffffff;border-radius:14px;border:1px solid #e5e7f1;overflow:hidden;box-shadow:0 6px 24px rgba(15,17,40,0.06);">
      <div style="padding:22px 28px;background:linear-gradient(135deg,#6d5efc,#22d3ee);color:#ffffff;">
        <div style="font-size:13px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.85;">Atom Connect · Video Support</div>
        <div style="font-size:22px;font-weight:700;margin-top:6px;">${title}</div>
      </div>
      <div style="padding:26px 28px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;">${greeting}</p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.55;">
          <strong>${agent}</strong> is ready to help you over a quick video call.
          You can join right from this device — no install, no account.
        </p>
        <div style="margin:22px 0;text-align:center;">
          <a href="${url}" style="display:inline-block;background:#6d5efc;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 26px;border-radius:10px;font-size:15px;">Join the call</a>
        </div>
        <p style="margin:0 0 8px;font-size:13px;color:#4b5170;line-height:1.55;">
          Or paste this link into your browser:
        </p>
        <p style="margin:0 0 22px;font-size:12.5px;color:#5a4bf0;word-break:break-all;">${url}</p>
        <div style="background:#f6f7fb;border:1px solid #e5e7f1;border-radius:10px;padding:16px 18px;margin-bottom:18px;">
          <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7a809c;margin-bottom:10px;">Before you join</div>
          <ul style="margin:0;padding-left:18px;font-size:13.5px;line-height:1.6;color:#14172b;">
            <li>Check your camera and microphone.</li>
            <li>Find a quiet, well-lit spot.</li>
            <li>Use the device with the camera you want to share.</li>
          </ul>
        </div>
        <p style="margin:0;font-size:12.5px;color:#7a809c;line-height:1.55;">
          Can't open the link? Reply to this email and ${escapeHtml(ctx.agentName.split(" ")[0])} will help you out.
        </p>
      </div>
      <div style="padding:14px 28px;background:#f9fafd;border-top:1px solid #e5e7f1;font-size:11.5px;color:#7a809c;text-align:center;">
        You received this because ${agent} invited you to a private support session on Atom Connect.
      </div>
    </div>
  </div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Deep links
// ---------------------------------------------------------------------------

export function normalizePhoneForWhatsApp(raw: string): string {
  return raw.replace(/[^0-9]/g, "");
}

export function buildMailtoUrl(email: string, ctx: InviteContext): string {
  const subject = encodeURIComponent(buildInviteSubject(ctx));
  const body = encodeURIComponent(buildInviteText(ctx));
  return `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}

export function buildWhatsAppUrl(phone: string, ctx: InviteContext): string {
  const number = normalizePhoneForWhatsApp(phone);
  return `https://wa.me/${number}?text=${encodeURIComponent(buildWhatsAppText(ctx))}`;
}
