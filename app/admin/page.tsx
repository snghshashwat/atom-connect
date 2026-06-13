import { requireRole } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { ToastProvider } from "@/components/Toast";
import { AdminClient } from "./AdminClient";

export default async function AdminPage() {
  const user = await requireRole("admin");
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role, color: user.color }}>
      <ToastProvider>
        <AdminClient />
      </ToastProvider>
    </AppShell>
  );
}
