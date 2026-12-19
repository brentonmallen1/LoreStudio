import { describe, expect, it } from "vitest";
import {
  IDLE_SECONDS,
  TICK_SECONDS,
  emptyToday,
  formatMinutes,
  localDay,
  todaySnapshot,
  trackStory,
  withTick,
} from "./writingToday";

describe("today's writing", () => {
  it("counts time only while there has been writing recently", () => {
    const now = 1_000_000;
    let t = emptyToday("2026-09-28");
    t = withTick(t, now, now - 30_000);
    expect(t.activeSeconds).toBe(TICK_SECONDS);
    t = withTick(t, now, now - (IDLE_SECONDS + 1) * 1000);
    expect(t.activeSeconds).toBe(TICK_SECONDS);
    t = withTick(t, now, null);
    expect(t.activeSeconds).toBe(TICK_SECONDS);
  });

  it("keeps the clock for the story being written in, today", () => {
    const now = Date.now();
    trackStory("story-a", now);
    expect(todaySnapshot()).toMatchObject({ storyId: "story-a", today: { day: localDay(now) } });
    trackStory("story-b", now);
    expect(todaySnapshot()?.storyId).toBe("story-b");
  });

  it("reads minutes the way a person would", () => {
    expect(formatMinutes(59)).toBe("0 min");
    expect(formatMinutes(42 * 60)).toBe("42 min");
    expect(formatMinutes(95 * 60)).toBe("1 h 35 min");
  });
});
