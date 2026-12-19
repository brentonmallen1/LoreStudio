import { useAIStore } from "../../stores/aiStore";
import { useStoryStore } from "../../stores/storyStore";

/**
 * Plan this scene with the Assistant (places idea 6): a new Scene Planner session for the open
 * scene, shown in the Assistant tab. The editor's ⋯ and the palette's "Plan Scene" both open it.
 */
export function planActiveScene(): void {
  const { activeStory, activeNode } = useStoryStore.getState();
  if (!activeStory || !activeNode) return;
  void useAIStore.getState().createSession("scene-plan", { storyId: activeStory.id, nodeId: activeNode.id });
}
