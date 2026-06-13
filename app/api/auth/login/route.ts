import { findUserByCredentials, setSession } from "@/lib/auth";
import { error, json } from "@/lib/apiAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (body.email || "").toString();
  const password = (body.password || "").toString();
  if (!email || !password) return error("Email and password are required", 400);

  const user = findUserByCredentials(email, password);
  if (!user) return error("Invalid email or password", 401, "invalid_credentials");

  await setSession(user.id);
  return json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role, color: user.color },
  });
}
