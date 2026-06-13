import { requireUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { ToastProvider } from "@/components/Toast";
import { DashboardClient } from "./DashboardClient";

export default async function DashboardPage() {
  const user = await requireUser();
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role, color: user.color }}>
      <ToastProvider>
        <DashboardClient />
      </ToastProvider>
    </AppShell>
  );
}
