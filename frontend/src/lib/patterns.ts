import type { StructureNode } from "../types";
import type { Beat, BeatSheet } from "../types/beats";

/**
 * Classic patterns (doc 29 D5): a beat sheet, by its one plain name. A pattern is a list of
 * moments many stories share and roughly where each falls; turned on, the Outline says which it has.
 * The system ones are seeded on the server (`services/seed.py` `BEAT_SHEETS`) with their plain
 * names and lines; here is the name a writer may have met each by, for small print, and the
 * order the pickers list them in. A writer's own beat sheets follow them.
 */

export const PATTERN_KNOWN_AS: Record<string, string> = {
  "three-act-beats": "Known as three-act structure",
  "save-the-cat": "Known as Blake Snyder's Save the Cat beat sheet",
  "story-circle": "Known as Dan Harmon's story circle",
  "heros-journey": "Known as the hero's journey, after Campbell and Vogler",
};

/** Simplest first: the picker's order. */
export const PATTERN_ORDER = ["three-act-beats", "save-the-cat", "story-circle", "heros-journey"];

/** Sheets in the pickers' order: the system patterns as listed, then the writer's own by name. */
export function inPatternOrder<T extends { id: string; name: string }>(sheets: T[]): T[] {
  const rank = (s: T) => {
    const at = PATTERN_ORDER.indexOf(s.id);
    return at < 0 ? PATTERN_ORDER.length : at;
  };
  return [...sheets].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** A moment of a pattern, and the scenes of this story that carry it, in reading order. */
export interface Moment {
  beat: Beat;
  carriers: StructureNode[];
}

/**
 * Where the story stands against a pattern: each moment, in the order they tend to fall, with
 * the scenes that carry it (a scene's `beat_id`). `scenes` are in reading order (`sceneLeaves`).
 */
export function patternStanding(sheet: Pick<BeatSheet, "beats">, scenes: StructureNode[]): Moment[] {
  return [...sheet.beats]
    .sort((a, b) => a.position_pct - b.position_pct)
    .map((beat) => ({ beat, carriers: scenes.filter((node) => node.beat_id === beat.id) }));
}

/** The moments by where they tend to fall: the middle is the half between the two quarter
 *  turns, both included, as every pattern here turns at each. A part with none is left out. */
export function momentsByPart(moments: Moment[]): { part: string; moments: Moment[] }[] {
  const partOf = (pct: number) => (pct < 25 ? "Beginning" : pct <= 75 ? "Middle" : "End");
  return ["Beginning", "Middle", "End"]
    .map((part) => ({ part, moments: moments.filter((m) => partOf(m.beat.position_pct) === part) }))
    .filter((p) => p.moments.length);
}

const WHERE: [number, string][] = [
  [0, "At the very start"],
  [10, "Near the start"],
  [25, "About a quarter of the way in"],
  [33, "About a third of the way in"],
  [50, "About halfway through"],
  [66, "About two thirds of the way in"],
  [75, "About three quarters of the way in"],
  [90, "Near the end"],
  [100, "At the very end"],
];

/** "About halfway through": where a moment tends to fall, in words. */
export function whereWords(pct: number): string {
  return WHERE.reduce((best, w) => (Math.abs(w[0] - pct) < Math.abs(best[0] - pct) ? w : best))[1];
}
