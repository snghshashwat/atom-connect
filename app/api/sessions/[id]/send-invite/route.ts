import { error, json, requireApiUser } from "@/lib/apiAuth";
import {
  buildInviteHtml,
  buildInviteSubject,
  buildInviteText,
  buildMailtoUrl,
  buildWhatsAppUrl,
  type InviteContext,
} from "@/lib/invite";
import { describeEmailBackend, emailServerEnabled, sendEmail } from "@/lib/email";
import * as svc from "@/lib/sessions";

export const dynamic = "force-dynamic";

// POST /api/sessions/:id/send-invite
//   body: { channel: "email" | "whatsapp", inviteUrl }
//
// For "email":
//   - If RESEND_API_KEY is set, sends the invite via Resend and returns
//     { sent: true, channel: "email" }.
//   - Otherwise returns a mailto: deep link the agent's browser opens so
//     they can send from their own mail client. { sent: false, openUrl }.
//
// For "whatsapp":
//   - Always returns a wa.me deep link (truly free, zero setup). The agent's
//     browser opens it in WhatsApp Web or the WhatsApp mobile app.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireApiUser("agent", "admin");
  if ("response" in auth) return auth.response;

  const session = svc.getSession(id);
  if (!session) return error("Session not found", 404);
  if (!svc.userCanAccessSession(auth.user, session)) {
    return error("You do not own this session", 403, "forbidden");
  }

  const body = (await req.json().catch(() => ({}))) as {
    channel?: string;
    inviteUrl?: string;
  };
  const channel = body.channel === "whatsapp" ? "whatsapp" : "email";
  const inviteUrl = (body.inviteUrl || "").trim();
  if (!inviteUrl || !/^https?:\/\//.test(inviteUrl)) {
    return error("Missing or invalid inviteUrl", 400);
  }

  const ctx: InviteContext = {
    sessionTitle: session.title,
    agentName: session.agentName,
    customerName: session.customerLabel,
    inviteUrl,
  };

  if (channel === "email") {
    if (!session.customerEmail) {
      return error("No customer email on file for this session", 400);
    }
    if (emailServerEnabled()) {
      const result = await sendEmail({
        to: session.customerEmail,
        subject: buildInviteSubject(ctx),
        text: buildInviteText(ctx),
        html: buildInviteHtml(ctx),
      });
      if (result.sent) {
        svc.logEvent(
          session.id,
          "session-created",
          `Invite emailed to ${session.customerEmail} via ${result.via ?? "server"}`,
          { id: auth.user.id, name: auth.user.name, role: auth.user.role },
        );
        return json({
          sent: true,
          channel: "email",
          id: result.id,
          via: result.via,
          previewUrl: result.previewUrl,
        });
      }
      // Backend tried but failed (e.g. unverified sender) — fall back to mailto so
      // the agent isn't left without a way to deliver the invite.
      return json({
        sent: false,
        channel: "email",
        openUrl: buildMailtoUrl(session.customerEmail, ctx),
        reason: result.reason || `Email backend (${describeEmailBackend()}) failed`,
      });
    }
    return json({
      sent: false,
      channel: "email",
      openUrl: buildMailtoUrl(session.customerEmail, ctx),
      reason:
        "No email backend configured. Opening your local mail client. Set ENABLE_ETHEREAL=1 for zero-setup demo email, or RESEND_API_KEY / SMTP_* for real delivery.",
    });
  }

  // WhatsApp — always deep link.
  if (!session.customerPhone) {
    return error("No customer phone on file for this session", 400);
  }
  return json({
    sent: false,
    channel: "whatsapp",
    openUrl: buildWhatsAppUrl(session.customerPhone, ctx),
  });
}
