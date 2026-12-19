import type { StructureNode } from "../../types";
import { useStoryStore } from "../../stores/storyStore";
import type { ResolvedNames, SessionContext } from "./sessionTypes";

/** A node anywhere in the story tree. */
export function findNode(nodes: StructureNode[], id: string): StructureNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findNode(n.children ?? [], id);
    if (found) return found;
  }
  return undefined;
}

/** The names a session's header shows for what it is about: the character, the scene, the story. */
export async function resolveNames(context: SessionContext): Promise<ResolvedNames> {
  const { characters, stories, structure } = useStoryStore.getState();
  return {
    characterName: context.characterId
      ? characters.find((c) => c.id === context.characterId)?.name
      : undefined,
    storyTitle: context.storyId ? stories.find((s) => s.id === context.storyId)?.title : undefined,
    nodeName: context.nodeId ? findNode(structure, context.nodeId)?.title : undefined,
  };
}
