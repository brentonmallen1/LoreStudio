import { useEffect, useSyncExternalStore } from "react";
import { useWriting } from "../../lib/writingGoals";
import { subscribeToday, todaySnapshot, trackStory } from "../../lib/writingToday";
import type { WritingOut } from "../../types/writing";

export interface TodayWords {
  /** Net words today in this story, and across every story (the daily goal's). */
  words: number;
  everywhere: number;
  /** Minutes spent typing today on this device (lib/writingToday.ts). */
  seconds: number;
  /** The server could not be reached: these are the last figures this browser had. */
  stale: boolean;
  writing: WritingOut | null;
}

/**
 * Today's writing in this story: the server's count of the words saved today (asked again a
 * moment after each save of the open scene) and this device's minutes spent typing.
 */
export function useTodayWords(storyId: string, savedWords: number): TodayWords {
  useEffect(() => trackStory(storyId), [storyId]);
  const snap = useSyncExternalStore(subscribeToday, todaySnapshot);
  const { writing, stale } = useWriting(storyId, savedWords);
  const seconds = snap?.storyId === storyId ? snap.today.activeSeconds : 0;
  return {
    words: writing?.today_words ?? 0,
    everywhere: writing?.today_everywhere ?? 0,
    seconds,
    stale,
    writing,
  };
}
