import type { StructuredResult, StructureNode } from "../../types";
import { SHORTCUTS, formatCombo } from "../keyboard/shortcuts";

/**
 * The scene planner as an Assistant session (places idea 6): what a plan in the conversation
 * may write to the scene sheet, and how. The fields are the ones the old planner window
 * applied; why it's here, the cast and the threads are for the author to decide.
 */
export type PlanField = "synopsis" | "entry_state" | "exit_state" | "key_events";

/** Each applyable field and its name on the scene sheet. */
export const PLAN_FIELDS: Record<PlanField, string> = {
  synopsis: "What happens",
  entry_state: "Starts",
  exit_state: "Ends",
  key_events: "Key events",
};

const isPlanField = (key: string): key is PlanField => key in PLAN_FIELDS;

/**
 * A plan as the conversation keeps it: the JSON the planner returned (the Chronicle stores
 * it so), drawn as cards again; anything else is shown as the words that came back.
 */
export function planOf(content: string): StructuredResult {
  try {
    const data: unknown = JSON.parse(content);
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return { success: true, data: data as Record<string, unknown> };
    }
  } catch {
    // Not a plan: the model's words, shown as they are.
  }
  return { success: false, raw_text: content };
}

/** One suggested value as the scene sheet stores it (key events are one per line). */
function asText(value: unknown): string {
  return Array.isArray(value) ? value.map(String).join("\n") : String(value ?? "");
}

/** The node update one field's Apply writes, or null for a field the sheet does not take. */
export function updateFor(key: string, value: unknown): Partial<Record<PlanField, string>> | null {
  if (!isPlanField(key)) return null;
  const text = asText(value).trim();
  return text ? { [key]: text } : null;
}

/** Apply all: every applyable field the plan filled, as one update (and one undo step). */
export function updateForAll(data: Record<string, unknown> | undefined): Partial<Record<PlanField, string>> {
  const update: Partial<Record<PlanField, string>> = {};
  for (const key of Object.keys(PLAN_FIELDS)) Object.assign(update, updateFor(key, data?.[key]));
  return update;
}

/** What the author is asked before anything is written: each field, and what it replaces. */
export function confirmText(
  update: Partial<Record<PlanField, string>>,
  node: Partial<StructureNode> | undefined,
): string {
  const lines = (Object.keys(update) as PlanField[]).map((key) => {
    const now = (node?.[key] ?? "").toString().trim();
    return now ? `• ${PLAN_FIELDS[key]}, replacing “${now}”` : `• ${PLAN_FIELDS[key]} (empty now)`;
  });
  return `Write this to the scene sheet?\n\n${lines.join("\n")}\n\n${formatCombo(SHORTCUTS.undo.combo)} undoes it.`;
}
