import { useStoryStore } from "../../stores/storyStore";
import type { ToolId } from "../../types/panel";
import DialogueTool from "./dialogue/DialogueTool";
import LorebookTool from "./LorebookTool";
import NovelScene from "./scene/NovelScene";

/**
 * What a tool on the rail shows (doc 11, doc 24 D11): the Lorebook list, the open scene's
 * dialogue as a thread, and in an adaptation the novel's own scene.
 */
export default function ToolTab({ tool }: { tool: ToolId }) {
  const { activeStory } = useStoryStore();
  if (!activeStory) return null;
  if (tool === "dialogue") return <DialogueTool />;
  if (tool === "novel") return <NovelScene />;
  return <LorebookTool />;
}
