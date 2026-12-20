// Bump when the terms or privacy notice change materially; users accept the
// current version again at their next sign-in.
export const LEGAL_VERSION = "2026-12-20";

export type LegalOperator = {
  entity: string;
  address: string;
  email: string;
  grievanceOfficer: { name: string; email: string };
};

const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;

// GO2GST_LEGAL holds the operating entity and the grievance officer that the
// DPDP Rules require us to name. Pages say plainly when it is not configured.
export function getLegalOperator(): LegalOperator | null {
  let value: Partial<LegalOperator> | null = null;
  try {
    value = JSON.parse(process.env.GO2GST_LEGAL ?? "null");
  } catch {
    value = null;
  }
  const fallback: Partial<LegalOperator> = {
    entity: process.env.GO2GST_LEGAL_ENTITY,
    address: process.env.GO2GST_LEGAL_ADDRESS,
    email: process.env.GO2GST_LEGAL_EMAIL || process.env.GO2GST_SUPPORT_EMAIL,
    grievanceOfficer: {
      name: process.env.GO2GST_GRIEVANCE_NAME || "",
      email: process.env.GO2GST_GRIEVANCE_EMAIL || process.env.GO2GST_SUPPORT_EMAIL || "",
    },
  };
  const merged = {
    entity: value?.entity || fallback.entity,
    address: value?.address || fallback.address,
    email: value?.email || fallback.email,
    grievanceOfficer: {
      name: value?.grievanceOfficer?.name || fallback.grievanceOfficer?.name,
      email: value?.grievanceOfficer?.email || fallback.grievanceOfficer?.email,
    },
  };
  if (!text(merged.entity) || !text(merged.address) || !text(merged.email) ||
      !text(merged.grievanceOfficer.name) || !text(merged.grievanceOfficer.email)) return null;
  return merged as LegalOperator;
}
