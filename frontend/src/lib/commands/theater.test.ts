import { describe, expect, it } from "vitest";
import { GUIDES } from "../../guides";
import { commandRegistry } from "./registry";
import "./series";
import { useStoryStore } from "../../stores/storyStore";

describe("searching for a stage play", () => {
  it("finds the command and the guide by either spelling", () => {
    useStoryStore.setState({ activeStory: { id: "s", story_format: "prose" } as never });
    const guide = GUIDES.find((g) => g.id === "screenplays");
    for (const word of ["theater", "theatre"]) {
      expect(commandRegistry.search(word).map((c) => c.id)).toContain("series-adapt");
      expect(guide?.keywords).toContain(word);
    }
    useStoryStore.setState({ activeStory: null });
  });
});
