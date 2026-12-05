// Bump when the terms or privacy notice change materially; users accept the
// current version again at their next sign-in.
export const LEGAL_VERSION = "2026-12-06";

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
  let value: Partial<LegalOperator> | null;
  try {
    value = JSON.parse(process.env.GO2GST_LEGAL ?? "null");
  } catch {
    return null;
  }
  if (!value || !text(value.entity) || !text(value.address) || !text(value.email) ||
      !text(value.grievanceOfficer?.name) || !text(value.grievanceOfficer?.email)) return null;
  return value as LegalOperator;
}
