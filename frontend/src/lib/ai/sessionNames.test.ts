import { describe, expect, it } from "vitest";
import { useStoryStore } from "../../stores/storyStore";
import type { Character, Story, StructureNode } from "../../types";
import { findNode, resolveNames } from "./sessionNames";

const scene = { id: "s", title: "The Lamp Room", children: [] } as unknown as StructureNode;
const tree = [
  { id: "a", title: "Act I", children: [{ id: "c", children: [scene] }] },
] as unknown as StructureNode[];

describe("findNode", () => {
  it("finds a scene deep in the tree", () => {
    expect(findNode(tree, "s")).toBe(scene);
    expect(findNode(tree, "x")).toBeUndefined();
  });
});

describe("resolveNames", () => {
  it("names the character, the scene and the story a session is about", async () => {
    // Given a story with a character and a scene deep in its tree
    useStoryStore.setState({
      structure: tree,
      stories: [{ id: "st", title: "Lighthouse" } as Story],
      characters: [{ id: "ch", name: "Ada" } as Character],
    });

    // When a session about all three resolves its names, and one about nothing known
    const named = await resolveNames({ storyId: "st", nodeId: "s", characterId: "ch" });
    const unknown = await resolveNames({ nodeId: "x" });

    // Then each is named, and the unknown one is left unnamed
    expect(named).toEqual({ characterName: "Ada", storyTitle: "Lighthouse", nodeName: "The Lamp Room" });
    expect(unknown).toEqual({ characterName: undefined, storyTitle: undefined, nodeName: undefined });
  });
});
