import { getSessionUser } from "@/lib/auth";
import { json } from "@/lib/apiAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await getSessionUser();
  return json({
    user: u ? { id: u.id, name: u.name, email: u.email, role: u.role, color: u.color } : null,
  });
}
