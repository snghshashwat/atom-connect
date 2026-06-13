import { error, json, requireApiUser } from "@/lib/apiAuth";
import * as svc from "@/lib/sessions";
import { sessionSummary } from "@/lib/view";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const sessions =
    auth.user.role === "admin"
      ? svc.listAllSessions()
      : svc.listSessionsForAgent(auth.user.id);
  return json({ sessions: sessions.map(sessionSummary) });
}

export async function POST(req: Request) {
  const auth = await requireApiUser("agent", "admin");
  if ("response" in auth) return auth.response;

  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    customerLabel?: string;
    customerEmail?: string;
    customerPhone?: string;
  };
  const title = (body.title || "").toString().slice(0, 120).trim();
  const customerLabel = body.customerLabel
    ? body.customerLabel.toString().slice(0, 80).trim()
    : undefined;
  const customerEmail = body.customerEmail
    ? body.customerEmail.toString().slice(0, 200).trim()
    : undefined;
  const customerPhone = body.customerPhone
    ? body.customerPhone.toString().slice(0, 32).trim()
    : undefined;
  if (!title) return error("A session title is required", 400);
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return error("Customer email is not a valid email address", 400);
  }
  if (customerPhone && !/^\+?[0-9][0-9\s\-()]{6,20}$/.test(customerPhone)) {
    return error("Customer phone is not a valid number", 400);
  }

  const session = svc.createSession(auth.user, title, customerLabel, customerEmail, customerPhone);
  return json({ session: sessionSummary(session) }, 201);
}
