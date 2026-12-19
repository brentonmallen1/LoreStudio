/**
 * Side panel commands (refactor doc 11): show a tool beside the page, open a page beside the
 * prose (doc 24 D2), show or hide the panel, close the tab you are on. Kept apart from
 * index.ts, which is at its size budget.
 */
import {
  BookOpen,
  BookUser,
  GitBranch,
  HelpCircle,
  MapPin,
  MessageSquare,
  PanelRight,
  Users,
  X,
} from "lucide-react";
import { commandRegistry } from "./registry";
import { usePanelStore } from "../../stores/panelStore";
import { useStoryStore } from "../../stores/storyStore";
import { launcherOf, type LorebookKind, type ToolId } from "../../types/panel";
import { SHORTCUTS, formatCombo } from "../keyboard/shortcuts";
import { STORY_ROUTES } from "../routes";
import { getAIAvailable, getMode } from "../mode";
import { canOpenBeside } from "../panel/pages";
import { openBesideTheProse } from "../panel/openBeside";
import { RAIL_TOUR_EVENT } from "../panel/railWords";

const inStory = () => !!useStoryStore.getState().activeStory;

// The rail's Lorebook, on one kind: these were three tools of their own, and keep their names.
const KINDS: { kind: LorebookKind; label: string; keywords: string[]; icon: typeof Users }[] = [
  {
    kind: "characters",
    label: "Characters beside the page",
    keywords: ["cast", "people", "panel"],
    icon: Users,
  },
  {
    kind: "places",
    label: "Places beside the page",
    keywords: ["locations", "settings", "panel"],
    icon: MapPin,
  },
  {
    kind: "threads",
    label: "Threads beside the page",
    keywords: ["plot", "mice", "subplot", "panel"],
    icon: GitBranch,
  },
];

for (const k of KINDS) {
  commandRegistry.register({
    id: `panel-open-${k.kind}`,
    label: k.label,
    keywords: [...k.keywords, "lorebook", "rail"],
    icon: k.icon,
    group: "Manuscript",
    when: inStory,
    action: () => usePanelStore.getState().openLorebook(k.kind),
  });
}

const TOOLS: { tool: ToolId; label: string; keywords: string[]; icon: typeof Users; when?: () => boolean }[] =
  [
    {
      // Characters, places and threads in one list (all of them, or one kind).
      tool: "lorebook",
      label: "Lorebook list beside the page",
      keywords: ["characters", "places", "threads", "cast", "list", "panel", "rail"],
      icon: BookUser,
    },
    {
      // The open scene's lines as a thread (doc 24 D8); it was "Dialogue only" in the scene's ⋯.
      tool: "dialogue",
      label: "Show the dialogue",
      keywords: ["dialogue", "dialog", "speakers", "conversation", "quotes", "dialogue only", "panel"],
      icon: MessageSquare,
    },
    {
      // A script adapted from a novel: the novel's version of the open scene (doc 25, P10).
      tool: "novel",
      label: "The novel beside the script",
      keywords: ["novel", "adaptation", "source", "book", "prose", "original", "panel"],
      icon: BookOpen,
      when: () => !!useStoryStore.getState().activeStory?.adapted_from_id,
    },
  ];

for (const t of TOOLS) {
  commandRegistry.register({
    id: `panel-open-${t.tool}`,
    label: t.label,
    keywords: t.keywords,
    icon: t.icon,
    group: "Manuscript",
    when: t.when ?? inStory,
    action: () => usePanelStore.getState().openTool(t.tool),
  });
}

commandRegistry.register({
  id: "panel-toggle",
  label: "Show or hide the side panel",
  keywords: ["panel", "notes", "sidebar", "tabs", "hide", "show"],
  icon: PanelRight,
  group: "View",
  shortcut: formatCombo(SHORTCUTS.togglePanel.combo),
  when: inStory,
  action: () => usePanelStore.getState().toggle(),
});

// The rail's one-time tour, again (doc 30 D8).
commandRegistry.register({
  id: "panel-rail-tour",
  label: "Show what the side panel's buttons do",
  keywords: ["rail", "icons", "buttons", "labels", "tour", "side panel", "what is this", "help"],
  icon: HelpCircle,
  group: "View",
  when: inStory,
  action: () => {
    window.dispatchEvent(new Event(RAIL_TOUR_EVENT));
  },
});

commandRegistry.register({
  id: "panel-close-tab",
  label: "Close this tab",
  keywords: ["panel", "tab", "close"],
  icon: X,
  group: "View",
  when: () => {
    // A tab, or the Assistant; This scene and the tools are not tabs to close.
    const { showing, open } = usePanelStore.getState();
    const launcher = launcherOf(showing);
    return inStory() && open && (!launcher || launcher === "assistant");
  },
  action: () => {
    const { showing, close } = usePanelStore.getState();
    close(showing);
  },
});

// Any page beside the prose (doc 24 D2): one command each, in the View group so the
// Navigation results for a page's name still lead with going there.
for (const route of STORY_ROUTES.filter(canOpenBeside)) {
  commandRegistry.register({
    id: `panel-beside-${route.id}`,
    label: `Open ${route.label} beside the prose`,
    keywords: [
      "beside",
      "side panel",
      "next to",
      "split",
      route.label.toLowerCase(),
      ...(route.keywords ?? []),
    ],
    icon: route.icon,
    group: "View",
    when: () => inStory() && route.modes.includes(getMode()) && (!route.ai || getAIAvailable()),
    action: () => openBesideTheProse(route.id),
  });
}
