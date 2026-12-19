import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { writingApi } from "../api/writing";
import type { WritingOut } from "../types/writing";
import { PREFS_ADOPTED_EVENT, rememberPref } from "./preferences/accountPrefs";
import { localDay } from "./writingToday";

/**
 * Writing goals: a daily word goal on the account, a story's word target and deadline, and the
 * words written each day, which the server counts from the scene saves (backend
 * services/writing_days.py). Goals are not AI and show in both modes. Quiet by design: a goal
 * is a figure beside the count, never a nag, a streak or a colour that scolds.
 */

// ── The daily goal (on the account) ─────────────────────────────────────

const GOAL = "ls_daily_goal";

/** A goal is a whole number of words above zero; anything else is no goal. */
export function parseGoal(raw: string | null | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : null;
}

function readGoal(): number | null {
  try {
    return parseGoal(localStorage.getItem(GOAL));
  } catch {
    return null;
  }
}

export const useDailyGoal = create<{ goal: number | null; setGoal: (goal: number | null) => void }>(
  (set) => ({
    goal: readGoal(),
    setGoal: (goal) => {
      rememberPref(GOAL, goal ? String(goal) : "");
      set({ goal });
    },
  }),
);

// The account's choice replaced the browser's (set on another device): show it.
window.addEventListener(PREFS_ADOPTED_EVENT, () => useDailyGoal.setState({ goal: readGoal() }));

// ── The server's figures, with this browser's last copy ─────────────────

/** How long after a save the figures are asked for again, so a run of saves asks once. */
export const REFRESH_MS = 2000;

const cacheKey = (storyId: string) => `ls_writing:${storyId}`;

/** The figures this browser last had for the story, if they are today's. */
export function readCached(storyId: string, today = localDay(Date.now())): WritingOut | null {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey(storyId)) ?? "null") as WritingOut | null;
    return saved?.today === today ? saved : null;
  } catch {
    return null;
  }
}

function keep(storyId: string, w: WritingOut): void {
  try {
    localStorage.setItem(cacheKey(storyId), JSON.stringify(w));
  } catch {
    // A full or refused storage only loses the copy shown while offline.
  }
}

/**
 * The story's writing figures from the server, asked for again a moment after each save
 * (`savedWords` changes). While the server cannot be reached, the last figures this browser
 * had today stand in, marked `stale`.
 */
export function useWriting(
  storyId: string,
  savedWords?: number,
): { writing: WritingOut | null; stale: boolean } {
  const [state, setState] = useState<{ storyId: string; writing: WritingOut | null; stale: boolean } | null>(
    null,
  );
  const asked = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      writingApi.get(storyId).then(
        (w) => {
          if (!live) return;
          keep(storyId, w);
          setState({ storyId, writing: w, stale: false });
        },
        () => live && setState((s) => (s?.storyId === storyId ? { ...s, stale: true } : s)),
      );
    // The first ask for a story goes at once; one after a save waits for the saves to settle.
    const timer = setTimeout(() => void load(), asked.current === storyId ? REFRESH_MS : 0);
    asked.current = storyId;
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [storyId, savedWords]);
  if (state?.storyId === storyId) return state;
  return { writing: readCached(storyId), stale: true };
}

// ── What the figures say ────────────────────────────────────────────────

/** A calendar day (YYYY-MM-DD) as a reader says it: "March 1". */
export function formatDay(iso: string, withYear = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  // eslint-disable-next-line no-restricted-syntax -- a calendar day, not an API timestamp
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** How far along a figure is toward its goal, 0 to 100. */
export function pctOf(value: number, goal: number | null | undefined): number {
  return goal ? Math.max(0, Math.min(100, Math.round((value / goal) * 100))) : 0;
}

/**
 * The pace a deadline asks for, in a line, or null without a target and a deadline. The
 * estimate's rule is the caller's to show beside it (`per_day_rule`).
 */
export function paceLine(
  w: Pick<WritingOut, "word_target" | "deadline" | "words_left" | "days_left" | "per_day">,
): string | null {
  if (!w.word_target || !w.deadline) return null;
  const by = formatDay(w.deadline);
  if (w.words_left === 0) return `Target reached, ahead of ${by}`;
  if (w.days_left !== null && w.days_left <= 0) return `${by} has passed. Move the deadline when you like`;
  if (w.per_day === null) return null;
  return `About ${w.per_day.toLocaleString()} words a day to reach it by ${by}`;
}

/** A day's words as a signed figure: "+420", "−80", "0". */
export function signed(n: number): string {
  if (n === 0) return "0";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString()}`;
}
