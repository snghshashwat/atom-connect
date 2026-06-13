import { json, requireApiUser } from "@/lib/apiAuth";
import { resetDB } from "@/lib/store";

export const dynamic = "force-dynamic";

// Demo convenience: restore the seed data. Admin only.
export async function POST() {
  const auth = await requireApiUser("admin");
  if ("response" in auth) return auth.response;
  resetDB();
  return json({ ok: true });
}
