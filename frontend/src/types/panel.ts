/** Types for the side panel and the story strip (refactor doc 11). */

/** One scene's signals from `GET /stories/{id}/scene-cast`. */
export interface SceneCastEntry {
  node_id: string;
  /** Point of view first, then by how often the prose names them. */
  character_ids: string[];
  location_ids: string[];
  thread_ids: string[];
  beat_id: string | null;
  status: string;
  word_count: number;
  /** The first words of the prose, plain text. */
  opening: string;
}

export interface SceneCast {
  scenes: SceneCastEntry[];
}

export type EntityKind = "character" | "location" | "thread" | "twist" | "compendium";

// Freewrite and Notes are not tools: the rail opens their pages as tabs (doc 24, 2026-10-09;
// Notes is the Compendium's Notes section since the places audit, 2026-12).
// Characters, Places and Threads are one Lorebook list with a kind switch (places audit, 2026-12).
export type ToolId = "lorebook" | "dialogue" | "novel";

/** What the rail's Lorebook lists: everything, grouped by kind, or one kind. */
export type LorebookKind = "all" | "characters" | "places" | "threads";

export const LOREBOOK_KINDS: { id: LorebookKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "characters", label: "Characters" },
  { id: "places", label: "Places" },
  { id: "threads", label: "Threads" },
];

/** The rail's old tools that are kinds of the Lorebook list now, for saved panels. */
export const RETIRED_TOOLS: Record<string, LorebookKind> = {
  "tool:characters": "characters",
  "tool:places": "places",
  "tool:threads": "threads",
};

/**
 * What the rail launches (doc 24 D11): This scene, each tool and the Assistant. A launcher
 * shows in the panel without becoming a tab; the tab strip holds only what the author opened.
 */
export type Launcher = "scene" | "assistant" | ToolId;

/**
 * What the tab strip holds: a thing from the Lorebook, or a page beside the prose (doc 24
 * D2). A page tab keeps where the author is inside the page (`path`, after `/stories/:id`),
 * so a Lorebook tab moved on to Places comes back on Places.
 */
export type PanelTab =
  | { id: string; kind: "entity"; entityKind: EntityKind; entityId: string; label: string }
  | { id: string; kind: "page"; routeId: string; path: string };

export const TOOL_LABELS: Record<ToolId, string> = {
  lorebook: "Lorebook",
  dialogue: "Dialogue",
  novel: "The novel",
};

/** The tools down the rail, in order. */
export const TOOLS: ToolId[] = ["lorebook", "dialogue", "novel"];

/** The tools a story has: "The novel" only in a script adapted from one (doc 25, P10). */
export function toolsFor(story: { adapted_from_id?: string | null } | null | undefined): ToolId[] {
  return TOOLS.filter((t) => t !== "novel" || !!story?.adapted_from_id);
}

export function entityTabId(kind: EntityKind, id: string): string {
  return `entity:${kind}:${id}`;
}

export function pageTabId(routeId: string): string {
  return `page:${routeId}`;
}

/** What the panel shows for a launcher: "scene", "assistant" or "tool:<id>". */
export function launcherId(launcher: Launcher): string {
  return launcher === "scene" || launcher === "assistant" ? launcher : `tool:${launcher}`;
}

/** The launcher an id names, or null when it names a tab (or nothing known). */
export function launcherOf(id: string): Launcher | null {
  if (id === "scene" || id === "assistant") return id;
  if (!id.startsWith("tool:")) return null;
  const tool = id.slice(5);
  return (TOOLS as string[]).includes(tool) ? (tool as ToolId) : null;
}
