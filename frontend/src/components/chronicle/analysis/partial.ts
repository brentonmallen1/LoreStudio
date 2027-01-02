import type { SectionConfig } from "../../ai/StructuredResponseRenderer";

/**
 * What can still be read in a reply that parsed but missed its shape. A section of the wrong
 * type is left out: printed as it came, it would show how the answer is stored, not what it says.
 */

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A stored name or flag ("needs_work") or an id, standing where a sentence should. */
const STORED_TOKEN = /^(\w+_\w+|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12})$/i;

function isJson(text: string): boolean {
  try {
    return typeof JSON.parse(text) === "object";
  } catch {
    return false;
  }
}

const words = (value: unknown): string =>
  typeof value === "string" && !STORED_TOKEN.test(value.trim()) && !isJson(value) ? value.trim() : "";

/** The sentences in a list, or in a single one given where a list should be. */
const sentences = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).map(words).filter(Boolean);

/** A section in the shape its type is drawn from, or null when nothing in it can be read. */
function section(value: unknown, type: SectionConfig["type"]): unknown {
  if (type !== "text") {
    const items = sentences(value);
    return items.length > 0 ? items : null;
  }
  const summary = words(isFields(value) ? value.summary : value);
  const details = Array.isArray(value) ? sentences(value) : isFields(value) ? sentences(value.details) : [];
  return summary || details.length > 0 ? { summary, details } : null;
}

const orNull = (fields: Fields): Fields | null => (Object.keys(fields).length > 0 ? fields : null);

/** The sections of `raw` that can be drawn, or null when none can. */
export function usableSections(raw: unknown, schema: SectionConfig[]): Fields | null {
  if (!isFields(raw)) return null;
  const kept = schema.map(({ key, type }) => [key, section(raw[key], type)] as const);
  return orNull(Object.fromEntries(kept.filter(([, value]) => value !== null)));
}

/** First-Pass also lists the gaps it found: those that say what they found are kept. */
export function usableFirstPass(raw: unknown, schema: SectionConfig[]): Fields | null {
  const given = isFields(raw) ? raw.gaps : null;
  const gaps = (Array.isArray(given) ? given : [given])
    // A gap given as a sentence is what it found, with no area or scenes to go with it.
    .map((gap) => (isFields(gap) ? gap : { finding: gap }) as Fields)
    .filter((gap) => words(gap.finding))
    .map((gap) => ({
      // An area is one of a few stored names, which the report writes out as words.
      area: typeof gap.area === "string" ? gap.area : "",
      severity: gap.severity,
      finding: words(gap.finding),
      scene_references: sentences(gap.scene_references),
      suggestion: words(gap.suggestion),
    }));
  return orNull({ ...usableSections(raw, schema), ...(gaps.length > 0 && { gaps }) });
}
