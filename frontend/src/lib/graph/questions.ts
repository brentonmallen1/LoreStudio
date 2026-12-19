/**
 * Where an answer from the graph leads: Ask the graph and search by meaning both return a
 * thing's kind and id, and this turns them into the page that holds it.
 */
import { sectionPath } from "../routes";

/** The Lorebook or Compendium section that holds each kind of thing, by its own id. */
const SECTIONS: Record<string, [string, string]> = {
  character: ["lorebook", "characters"],
  location: ["lorebook", "places"],
  culture: ["lorebook", "cultures"],
  system: ["lorebook", "systems"],
  era: ["lorebook", "history"],
  event: ["lorebook", "history"],
  calendar: ["lorebook", "calendars"],
  thread: ["promises", "threads"],
  research: ["compendium", "research"],
};

/** The page for a thing in the graph; a note opens its scene when it has one. */
export function thingPath(
  storyId: string,
  thing: { kind: string; ref_id: string; scene_id?: string | null },
): string {
  if (thing.kind === "scene") return `/stories/${storyId}/write/${thing.ref_id}`;
  if (thing.scene_id) return `/stories/${storyId}/write/${thing.scene_id}`;
  if (thing.kind === "note") return sectionPath(storyId, "compendium", "notes");
  const section = SECTIONS[thing.kind];
  return section ? sectionPath(storyId, section[0], section[1], thing.ref_id) : `/stories/${storyId}`;
}

/**
 * The first things of each kind to fill a question's blanks, never the same one twice:
 * "Scenes where A and B appear together" starts on two different characters.
 */
export function defaultRefs(params: string[], byKind: Record<string, { ref_id: string }[]>): string[] {
  const used: Record<string, number> = {};
  return params.map((kind) => {
    const i = used[kind] ?? 0;
    used[kind] = i + 1;
    return byKind[kind]?.[i]?.ref_id ?? "";
  });
}
