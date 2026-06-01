/**
 * Correction Rule Engine (ALF-inspired).
 * Applies deterministic rules post-extraction to fix known patterns.
 * Rules are stored in DB and managed by CA/admin users.
 */

import { db } from "./db";

interface Condition {
  field: string;
  op: "equals" | "not_equals" | "contains" | "starts_with" | "ends_with" | "in" | "not_in" | "greater_than" | "less_than" | "is_null" | "is_not_null";
  value?: any;
}

interface Action {
  set: string;
  value: any;
}

interface Rule {
  id: string;
  name: string;
  conditions: Condition[];
  actions: Action[];
  priority: number;
  scope: string | null;
}

function getNestedValue(obj: any, path: string): any {
  return path.split(".").reduce((o, k) => o?.[k], obj);
}

function setNestedValue(obj: any, path: string, value: any) {
  const keys = path.split(".");
  const last = keys.pop()!;
  const target = keys.reduce((o, k) => {
    if (!o[k]) o[k] = {};
    return o[k];
  }, obj);
  target[last] = value;
}

function evaluateCondition(data: any, condition: Condition): boolean {
  const fieldValue = getNestedValue(data, condition.field);

  switch (condition.op) {
    case "equals": return fieldValue === condition.value;
    case "not_equals": return fieldValue !== condition.value;
    case "contains": return typeof fieldValue === "string" && fieldValue.includes(condition.value);
    case "starts_with": return typeof fieldValue === "string" && fieldValue.startsWith(condition.value);
    case "ends_with": return typeof fieldValue === "string" && fieldValue.endsWith(condition.value);
    case "in": return Array.isArray(condition.value) && condition.value.includes(fieldValue);
    case "not_in": return Array.isArray(condition.value) && !condition.value.includes(fieldValue);
    case "greater_than": return typeof fieldValue === "number" && fieldValue > condition.value;
    case "less_than": return typeof fieldValue === "number" && fieldValue < condition.value;
    case "is_null": return fieldValue === null || fieldValue === undefined;
    case "is_not_null": return fieldValue !== null && fieldValue !== undefined;
    default: return false;
  }
}

function matchesAllConditions(data: any, conditions: Condition[]): boolean {
  return conditions.every((c) => evaluateCondition(data, c));
}

/** Apply correction rules to extracted data. Returns modified data + list of applied rules. */
export async function applyRules(
  extracted: any,
  orgId: string
): Promise<{ data: any; appliedRules: string[] }> {
  const rules = await db.correctionRule.findMany({
    where: { orgId, active: true },
    orderBy: { priority: "desc" },
  });

  const appliedRules: string[] = [];
  const appliedScopes = new Set<string>();

  for (const rule of rules) {
    // Scope-based mutual exclusion: only one rule per scope
    if (rule.scope && appliedScopes.has(rule.scope)) continue;

    const conditions = rule.conditions as unknown as Condition[];
    const actions = rule.actions as unknown as Action[];

    if (matchesAllConditions(extracted, conditions)) {
      for (const action of actions) {
        setNestedValue(extracted, action.set, action.value);
      }
      appliedRules.push(rule.id);
      if (rule.scope) appliedScopes.add(rule.scope);

      // Increment applied count
      await db.correctionRule.update({
        where: { id: rule.id },
        data: { appliedCount: { increment: 1 } },
      });
    }
  }

  return { data: extracted, appliedRules };
}

/** Validate a rule's schema before saving */
export function validateRuleSchema(conditions: any[], actions: any[]): string[] {
  const errors: string[] = [];
  const validOps = ["equals", "not_equals", "contains", "starts_with", "ends_with", "in", "not_in", "greater_than", "less_than", "is_null", "is_not_null"];

  for (const c of conditions) {
    if (!c.field) errors.push("Condition missing 'field'");
    if (!c.op || !validOps.includes(c.op)) errors.push(`Invalid operator: ${c.op}`);
  }
  for (const a of actions) {
    if (!a.set) errors.push("Action missing 'set' field path");
  }
  return errors;
}
