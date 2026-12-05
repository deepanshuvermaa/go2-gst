import { AppShell } from "@/components/layout";
import { OnboardingTour } from "@/components/onboarding-tour";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (!await getCurrentUser()) redirect("/login");
  return (
    <AppShell>
      {children}
      <OnboardingTour />
    </AppShell>
  );
}
