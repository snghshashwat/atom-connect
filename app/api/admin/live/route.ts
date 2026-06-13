import { json, requireApiUser } from "@/lib/apiAuth";
import { getHub } from "@/lib/rtc/hub";
import * as svc from "@/lib/sessions";
import { sessionSummary } from "@/lib/view";

export const dynamic = "force-dynamic";

// Live operations feed for the admin dashboard (polled).
export async function GET() {
  const auth = await requireApiUser("admin");
  if ("response" in auth) return auth.response;

  return json({
    stats: getHub().liveStats(),
    sessions: svc.listAllSessions().map(sessionSummary),
  });
}
