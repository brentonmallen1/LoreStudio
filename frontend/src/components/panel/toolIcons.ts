import { BookOpen, BookUser, MessageSquare } from "lucide-react";
import type { ToolId } from "../../types/panel";

/** One icon per tool, for the rail and the + Open… menu. */
export const TOOL_ICONS: Record<ToolId, typeof BookUser> = {
  lorebook: BookUser,
  dialogue: MessageSquare,
  novel: BookOpen,
};
