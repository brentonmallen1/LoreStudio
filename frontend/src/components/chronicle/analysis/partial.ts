import type { SectionConfig } from "../../ai/StructuredResponseRenderer";

/**
 * What can still be read in a reply that parsed but missed its shape. A section of the wrong
 * type is left out: printed as it came, it would show how the answer is stored, not what it says.
 */

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
/** A stored name or flag ("needs_work") standing where a sentence should. */
const STORED_NAME = /^[a-z\d]+(_[a-z\d]+)+$/;
/** A whole sentence that only says there are no gaps. */
const NO_GAPS =
  /^(n\/?a|(there (are|were) )?(none|nothing|no ((intent|major|significant|notable|clear|obvious) )*(gaps?|issues?))( (was|were))?( (found|identified|detected|noted))?)\W*$/i;
/** Sections that list scenes. An author may title one "the_ferry", so only an id is dropped. */
const SCENE_TITLES = ["slow_spots"];

function isJson(text: string): boolean {
  try {
    return typeof JSON.parse(text) === "object";
  } catch {
    return false;
  }
}

/** A scene's title, or "" for anything that is not one. */
function title(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return ID.test(text) || isJson(text) ? "" : text;
}

/** A sentence, or "" for anything that is not one. */
const words = (value: unknown): string => (STORED_NAME.test(title(value)) ? "" : title(value));

/** The sentences in a list, or in a single one given where a list should be. */
const sentences = (value: unknown, read = words): string[] =>
  (Array.isArray(value) ? value : [value]).map((item) => read(item)).filter(Boolean);

/** A section in the shape its type is drawn from, or null when nothing in it can be read. */
function section(value: unknown, { key, type }: SectionConfig): unknown {
  if (type !== "text") {
    const items = sentences(value, SCENE_TITLES.includes(key) ? title : words);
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
  const kept = schema.map((config) => [config.key, section(raw[config.key], config)] as const);
  return orNull(Object.fromEntries(kept.filter(([, value]) => value !== null)));
}

/** First-Pass also lists the gaps it found: those that say what they found are kept. */
export function usableFirstPass(raw: unknown, schema: SectionConfig[]): Fields | null {
  const given = isFields(raw) ? raw.gaps : null;
  const gaps = (Array.isArray(given) ? given : [given])
    // A gap given as a sentence is what it found, with no area or scenes to go with it.
    .map((gap) => (isFields(gap) ? gap : { finding: gap }) as Fields)
    .filter((gap) => words(gap.finding) && !NO_GAPS.test(words(gap.finding)))
    .map((gap) => ({
      // An area is one of a few stored names, which the report writes out as words.
      area: typeof gap.area === "string" ? gap.area : "",
      severity: gap.severity,
      finding: words(gap.finding),
      scene_references: sentences(gap.scene_references, title),
      suggestion: words(gap.suggestion),
    }));
  return orNull({ ...usableSections(raw, schema), ...(gaps.length > 0 && { gaps }) });
}
