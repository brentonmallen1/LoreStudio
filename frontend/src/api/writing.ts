import { request } from "./request";
import type { WritingOut } from "../types/writing";

/** Writing goals: today's words, the last thirty days and the pace to a deadline. Reading only. */
export const writingApi = {
  get: (storyId: string) => request<WritingOut>(`/stories/${storyId}/writing`),
};
