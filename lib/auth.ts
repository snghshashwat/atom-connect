import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDB } from "./store";
import type { User, UserRole } from "./types";

const SESSION_COOKIE = "atom_session";

/** Reads the logged-in agent/admin from the session cookie. Customers are not Users. */
export async function getSessionUser(): Promise<User | null> {
  const store = await cookies();
  const userId = store.get(SESSION_COOKIE)?.value;
  if (!userId) return null;
  return getDB().users.find((u) => u.id === userId) ?? null;
}

/** For Server Components / pages: redirect unauthenticated users to /login. */
export async function requireUser(): Promise<User> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return u;
}

/** For Server Components / pages: redirect users lacking the required role to /forbidden. */
export async function requireRole(...roles: UserRole[]): Promise<User> {
  const u = await requireUser();
  if (!roles.includes(u.role)) redirect("/forbidden");
  return u;
}

export async function setSession(userId: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export function findUserByCredentials(email: string, password: string): User | null {
  return (
    getDB().users.find(
      (u) => u.email.toLowerCase() === email.toLowerCase().trim() && u.password === password,
    ) ?? null
  );
}
