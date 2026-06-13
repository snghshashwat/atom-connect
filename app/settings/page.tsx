import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/PublicShell";
import { SettingsClient } from "./SettingsClient";

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (user) {
    return (
      <AppShell user={{ name: user.name, email: user.email, role: user.role, color: user.color }}>
        <SettingsClient />
      </AppShell>
    );
  }
  return (
    <PublicShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "clamp(20px, 4vw, 40px)", width: "100%" }}>
        <SettingsClient />
      </div>
    </PublicShell>
  );
}
