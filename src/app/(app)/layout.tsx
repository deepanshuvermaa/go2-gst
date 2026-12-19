import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { TaxAssistant } from "@/components/tax-assistant";
import { ErrorReporter } from "@/components/error-reporter";
import { getCurrentUser } from "@/lib/auth";
import { getBillingSummary } from "@/lib/entitlements";
import { featureForPath } from "@/lib/features";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const path = (await headers()).get("x-go2gst-path") ?? "";
  if (path.startsWith("/admin") && user.role !== "ADMIN") redirect("/dashboard");
  const feature = featureForPath(path);
  if (feature && user.disabledFeatures.includes(feature)) redirect("/dashboard?unavailable=1");

  const plan = await getBillingSummary(user.id).catch(() => null);
  const me = { name: user.name, role: user.role, plan: plan?.name ?? "Free", disabledFeatures: user.disabledFeatures };
  const assistant = !user.disabledFeatures.includes("assistant");

  return (
    <AppShell me={me} overlay={<>{assistant && <TaxAssistant name={user.name} />}<ErrorReporter /></>}>
      {children}
    </AppShell>
  );
}
