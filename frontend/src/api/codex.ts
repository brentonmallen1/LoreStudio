import { request } from "./request";

/**
 * Codex: the story's knowledge graph and its semantic index (doc 07).
 * Kept out of client.ts (size budget).
 */
export interface CodexIndexStats {
  chunks: number;
  embedded: number;
  pending: number;
  tokens: number;
  bytes: number;
  dim: number;
  models: string[];
  /** "sqlite-vec" or "python" — which one actually answers a search here. */
  backend: string;
  effective_embed_model: string;
}

export interface CodexSettings {
  embed_model: string | null;
  effective_embed_model: string;
  search_backend: string;
}

export interface CodexNode {
  id: string;
  kind: string;
  label: string;
  summary: string;
  ref_id: string;
  props: Record<string, unknown>;
}

export interface CodexEdge {
  id: string;
  kind: string;
  src_id: string;
  dst_id: string;
  props: Record<string, unknown>;
  /** "author" | "derived" | "llm" — llm edges are proposals, drawn dashed. */
  source: string;
  confidence: number;
}

export interface CodexGraph {
  nodes: CodexNode[];
  edges: CodexEdge[];
  counts: Record<string, number>;
}

export interface CodexEdgeDetail {
  id: string;
  kind: string;
  direction: string;
  other_id: string;
  other_kind: string;
  other_label: string;
  other_ref_id: string;
  source: string;
  confidence: number;
  props: Record<string, unknown>;
}

export interface CodexNodeDetail {
  node: CodexNode;
  edges: CodexEdgeDetail[];
  chunks: number;
  embedded: number;
  tokens: number;
  ai_calls: number;
}

export interface ScenePresenceRow {
  character_id: string;
  name: string;
  /** pov | participant | mentioned | absent */
  role: string | null;
  /** pov | dialogue | mention | manual — how the Codex worked it out. */
  basis: string | null;
  overridden: boolean;
}

export interface ScenePresenceRead {
  synced: boolean;
  characters: ScenePresenceRow[];
}

/** A fixed question the graph answers exactly (Connections › Ask the graph). */
export interface GraphQuestion {
  id: string;
  label: string;
  /** The kind of thing each blank takes: "character", "location" or "thread". */
  params: string[];
  help: string;
}

export interface GraphAnswerRow {
  /** "scene" or "character": what the row links to. */
  kind: string;
  ref_id: string;
  label: string;
  detail: string;
  /** A scene's chapter. */
  context: string;
}

export interface GraphAnswer {
  question: string;
  title: string;
  summary: string;
  rows: GraphAnswerRow[];
  /** False when the graph has never been built. */
  synced: boolean;
}

export interface MeaningResult {
  kind: string;
  ref_id: string;
  label: string;
  text: string;
  /** Where the passage is from, in words. */
  why: string;
  score: number;
  /** The scene a scene passage or a note belongs to. */
  scene_id: string | null;
}

export interface MeaningSearch {
  results: MeaningResult[];
  /** Passages with a vector from the chosen model; none means nothing to search. */
  indexed: number;
  /** False when the embedding model could not be reached. */
  available: boolean;
  model: string;
}

export const codexApi = {
  settings: () => request<CodexSettings>("/codex/settings"),
  updateSettings: (embedModel: string | null) =>
    request<CodexSettings>("/codex/settings", {
      method: "PATCH",
      body: JSON.stringify({ embed_model: embedModel }),
    }),
  indexStats: (storyId: string) => request<CodexIndexStats>(`/stories/${storyId}/codex/index`),
  reindex: (storyId: string) =>
    request<{ job_id: string }>(`/stories/${storyId}/codex/index`, { method: "POST" }),
  sync: (storyId: string) =>
    request<{ job_id: string }>(`/stories/${storyId}/codex/sync`, { method: "POST" }),
  graph: (storyId: string) => request<CodexGraph>(`/stories/${storyId}/codex`),
  node: (storyId: string, nodeId: string) =>
    request<CodexNodeDetail>(`/stories/${storyId}/codex/nodes/${nodeId}`),
  questions: () => request<GraphQuestion[]>("/codex/questions"),
  ask: (storyId: string, question: string, refs: string[]) => {
    const params = new URLSearchParams({ question });
    for (const ref of refs) params.append("ref", ref);
    return request<GraphAnswer>(`/stories/${storyId}/codex/ask?${params}`);
  },
  search: (storyId: string, q: string) =>
    request<MeaningSearch>(`/stories/${storyId}/codex/search?${new URLSearchParams({ q })}`),
  presence: (storyId: string, nodeId: string) =>
    request<ScenePresenceRead>(`/stories/${storyId}/codex/presence/${nodeId}`),
  setPresence: (storyId: string, nodeId: string, characterId: string, role: string) =>
    request<{ role: string; source: string }>(`/stories/${storyId}/codex/presence`, {
      method: "POST",
      body: JSON.stringify({ node_id: nodeId, character_id: characterId, role }),
    }),
};
