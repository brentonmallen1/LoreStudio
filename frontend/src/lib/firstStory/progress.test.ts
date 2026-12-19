import { beforeEach, describe, expect, it } from "vitest";
import { guideStatus, offersFirstStory, writeProgress } from "./progress";

describe("how far the First story guide has got, for its way in on Plan with questions", () => {
  beforeEach(() => localStorage.clear());

  it("says Not started until opened, the step while on the way, and Done once the scene is written", () => {
    expect(guideStatus("s1")).toBe("Not started");
    writeProgress("s1", { step: 2, done: ["idea", "who"] });
    expect(guideStatus("s1")).toBe("Step 3 of 7");
    writeProgress("s1", { step: 6, done: ["idea", "write"] });
    expect(guideStatus("s1")).toBe("Done");
  });
});

describe("which stories the First story guide is offered for", () => {
  it("is a book of its own in prose, not a script or a later book in a series", () => {
    expect(offersFirstStory("prose", false)).toBe(true);
    expect(offersFirstStory("screenplay", false)).toBe(false);
    expect(offersFirstStory("stage_play", false)).toBe(false);
    expect(offersFirstStory("prose", true)).toBe(false);
  });
});
