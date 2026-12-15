import { request } from "./request";

/** One version of a scene: as it stood at the end of a sitting (services/scene_history.py). */
export interface SceneVersion {
  id: string;
  at: string;
  words: number;
  /** The newest version, when it is what the scene holds now. */
  current: boolean;
  /** "Before the first save here", "As it is now", or empty. */
  label: string;
}

/** A scene's history: kept out of client.ts (size budget). */
export const sceneHistoryApi = {
  list: (nodeId: string) => request<SceneVersion[]>(`/structure/${nodeId}/history`),
  read: (nodeId: string, versionId: string) =>
    request<{ id: string; content: string }>(`/structure/${nodeId}/history/${versionId}`),
  /** Put a version back: one change on the undo timeline. */
  restore: (nodeId: string, versionId: string) =>
    request<{ id: string; content: string; word_count: number; updated_at: string }>(
      `/structure/${nodeId}/history/${versionId}/restore`,
      { method: "POST" },
    ),
};
