import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WritingOut } from "../types/writing";
import {
  formatDay,
  paceLine,
  parseGoal,
  pctOf,
  readCached,
  signed,
  useDailyGoal,
  useWriting,
} from "./writingGoals";
import { localDay } from "./writingToday";

const get = vi.fn();
vi.mock("../api/writing", () => ({ writingApi: { get: (id: string) => get(id) } }));

const TODAY = localDay(Date.now());
const figures = (over: Partial<WritingOut> = {}): WritingOut => ({
  today: TODAY,
  today_words: 120,
  today_everywhere: 300,
  days: [],
  current: 5_000,
  word_target: 15_000,
  deadline: "2027-01-31",
  words_left: 10_000,
  days_left: 40,
  per_day: 250,
  per_day_rule: "The words left, spread evenly over the days to the deadline, today included.",
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  get.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("parseGoal", () => {
  it("keeps a whole number above zero and drops anything else", () => {
    // Given what a writer might type / Then only a positive whole number is a goal
    expect(parseGoal("750")).toBe(750);
    expect(parseGoal("")).toBeNull();
    expect(parseGoal("0")).toBeNull();
    expect(parseGoal("-5")).toBeNull();
    expect(parseGoal("12.5")).toBeNull();
    expect(parseGoal("lots")).toBeNull();
    expect(parseGoal(null)).toBeNull();
  });
});

describe("figures in words", () => {
  it("signs a day's words, with a true minus for a day of cutting", () => {
    expect(signed(420)).toBe("+420");
    expect(signed(-80)).toBe("−80");
    expect(signed(0)).toBe("0");
    expect(signed(1500)).toBe("+1,500");
  });

  it("holds a percentage between 0 and 100, and 0 without a goal", () => {
    expect(pctOf(250, 1000)).toBe(25);
    expect(pctOf(2000, 1000)).toBe(100);
    expect(pctOf(-50, 1000)).toBe(0);
    expect(pctOf(250, null)).toBe(0);
  });

  it("says a calendar day the American way, with the year on request", () => {
    expect(formatDay("2027-03-01")).toBe("March 1");
    expect(formatDay("2027-03-01", true)).toBe("March 1, 2027");
  });
});

describe("paceLine", () => {
  it("says the words a day a deadline asks for", () => {
    expect(paceLine(figures())).toBe("About 250 words a day to reach it by January 31");
  });

  it("says the target is reached, and says nothing that scolds once the day has passed", () => {
    expect(paceLine(figures({ words_left: 0, per_day: 0 }))).toBe("Target reached, ahead of January 31");
    expect(paceLine(figures({ days_left: 0, per_day: null }))).toBe(
      "January 31 has passed. Move the deadline when you like",
    );
  });

  it("is silent without both a target and a deadline", () => {
    expect(paceLine(figures({ deadline: null }))).toBeNull();
    expect(paceLine(figures({ word_target: null }))).toBeNull();
  });
});

describe("readCached", () => {
  it("returns this browser's copy only while it is today's", () => {
    // Given a copy kept for the story
    localStorage.setItem("ls_writing:s1", JSON.stringify(figures()));
    // Then it stands in today, and not on another day
    expect(readCached("s1")?.today_words).toBe(120);
    expect(readCached("s1", "1999-01-01")).toBeNull();
    expect(readCached("other")).toBeNull();
  });

  it("returns nothing for a copy that does not parse", () => {
    localStorage.setItem("ls_writing:s1", "{not json");
    expect(readCached("s1")).toBeNull();
  });
});

describe("useDailyGoal", () => {
  it("keeps the goal as an account preference, and clears it to none", () => {
    // When the writer sets a goal / Then the preference holds it
    act(() => useDailyGoal.getState().setGoal(800));
    expect(useDailyGoal.getState().goal).toBe(800);
    expect(localStorage.getItem("ls_daily_goal")).toBe("800");
    // When they empty it / Then there is no goal
    act(() => useDailyGoal.getState().setGoal(null));
    expect(useDailyGoal.getState().goal).toBeNull();
    expect(localStorage.getItem("ls_daily_goal")).toBe("");
  });
});

describe("useWriting", () => {
  it("shows the server's figures and keeps a copy for when it cannot be reached", async () => {
    // Given the server answers
    get.mockResolvedValue(figures());
    // When the hook asks
    const { result } = renderHook(() => useWriting("s1"));
    // Then the figures are live and kept in this browser
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.writing?.today_words).toBe(120);
    expect(readCached("s1")?.today_words).toBe(120);
  });

  it("shows the last copy, marked stale, while the server is out of reach", async () => {
    // Given a copy from earlier today and a server that does not answer
    localStorage.setItem("ls_writing:s1", JSON.stringify(figures({ today_words: 60 })));
    get.mockRejectedValue(new Error("offline"));
    // When the hook asks
    const { result } = renderHook(() => useWriting("s1"));
    await waitFor(() => expect(get).toHaveBeenCalled());
    // Then the copy stands in, marked as the last known
    expect(result.current.writing?.today_words).toBe(60);
    expect(result.current.stale).toBe(true);
  });

  it("asks again a moment after a save, not at once", async () => {
    // Given the first figures are in
    vi.useFakeTimers();
    get.mockResolvedValue(figures());
    const { result, rerender } = renderHook(({ saved }) => useWriting("s1", saved), {
      initialProps: { saved: 10 },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(get).toHaveBeenCalledTimes(1);
    // When a save changes the scene's words / Then the next ask waits for the saves to settle
    get.mockResolvedValue(figures({ today_words: 130 }));
    rerender({ saved: 20 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(get).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.writing?.today_words).toBe(130);
  });
});
