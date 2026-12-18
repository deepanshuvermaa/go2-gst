import { getCurrentUser } from "@/lib/auth";
import { EMPTY_PROFILE, SettingsForm, type OrgProfile } from "./settings-form";

function profileFromOrg(org: Record<string, unknown> | null | undefined): OrgProfile {
  if (!org) return EMPTY_PROFILE;
  const text = (key: keyof OrgProfile) => (typeof org[key] === "string" ? org[key] as string : "");
  return {
    name: text("name"), gstin: text("gstin"), pan: text("pan"), address: text("address"), city: text("city"),
    state: text("state"), stateCode: text("stateCode"), pincode: text("pincode"), phone: text("phone"), email: text("email"),
    bankName: text("bankName"), bankAccount: text("bankAccount"), bankIfsc: text("bankIfsc"), bankBranch: text("bankBranch"), upiId: text("upiId"),
  };
}

export default async function SettingsPage() {
  const user = await getCurrentUser();
  return (
    <SettingsForm
      initial={profileFromOrg(user?.organization as Record<string, unknown> | null)}
      telegramConfigured={!!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET)}
    />
  );
}
