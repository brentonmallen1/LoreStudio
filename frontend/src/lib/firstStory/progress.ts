import type { StoryFormat } from "../../types";
import { STEPS, type StepId } from "./steps";

/**
 * Where the author is in the First story guide, per story and per browser: which step, which are
 * done, and what each step made, so going back edits it instead of making another. The things
 * themselves are story data; this only remembers the walkthrough.
 */
export interface Progress {
  step: number;
  done: StepId[];
  characterId?: string;
  threadId?: string;
  twistId?: string;
  sceneIds?: string[];
}

const key = (storyId: string) => `ls_first_story:${storyId}`;

export function readProgress(storyId: string): Progress {
  try {
    const raw = localStorage.getItem(key(storyId));
    if (raw) return { step: 0, done: [], ...(JSON.parse(raw) as Partial<Progress>) };
  } catch {
    /* private window or blocked storage: start at the top */
  }
  return { step: 0, done: [] };
}

export function writeProgress(storyId: string, p: Progress) {
  try {
    localStorage.setItem(key(storyId), JSON.stringify(p));
  } catch {
    /* the walkthrough still works; it just won't remember */
  }
}

/**
 * How far the author has got, for the guide's way in on Plan with questions: "Done" once the
 * first scene is written, "Step 3 of 7" while on the way, "Not started" when it was never
 * opened in this browser.
 */
export function guideStatus(storyId: string): string {
  try {
    if (localStorage.getItem(key(storyId)) === null) return "Not started";
  } catch {
    return "Not started";
  }
  const p = readProgress(storyId);
  if (p.done.includes("write")) return "Done";
  return `Step ${Math.min(p.step, STEPS.length - 1) + 1} of ${STEPS.length}`;
}

/** The guide is written for prose, and for a book of its own: a new story's dialog offers it, and
 *  Plan with questions makes its way in stand out, only then. */
export function offersFirstStory(format: StoryFormat, laterBook: boolean): boolean {
  return !laterBook && format === "prose";
}

const QUIET_KEY = "ls_first_story_quiet";

/** Whether "Not now" put the guide's way in on Plan with questions to one quiet line, in this
 *  browser, for every story. */
export function guideQuiet(): boolean {
  try {
    return localStorage.getItem(QUIET_KEY) === "1";
  } catch {
    return false;
  }
}

export function quietGuide() {
  try {
    localStorage.setItem(QUIET_KEY, "1");
  } catch {
    /* private window: quiet for this visit only */
  }
}
