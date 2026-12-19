import { Fragment, useRef } from "react";
import {
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  Feather,
  FileText,
  NotebookPen,
  PanelRight,
  PictureInPicture2,
  StickyNote,
} from "lucide-react";
import { AI_WINDOW_PATH } from "../../lib/ai/panelChannel";
import { useAIAvailable } from "../../lib/mode";
import { SHORTCUTS, formatCombo } from "../../lib/keyboard/shortcuts";
import { sectionAt } from "../../lib/panel/pages";
import { sceneTabLabel } from "../../lib/panel/tabLabel";
import { findRoute } from "../../lib/routes";
import { useAIStore } from "../../stores/aiStore";
import { usePanelStore } from "../../stores/panelStore";
import { useStoryStore } from "../../stores/storyStore";
import { TOOL_LABELS, launcherId, pageTabId, toolsFor, type Launcher } from "../../types/panel";
import { ASSISTANT_LINE, FREEWRITE_LINE, NOTES_LINE, SCENE_LINE, toolLine } from "../../lib/panel/railWords";
import { useHoverTip } from "../common/useHoverTip";
import RailTour from "./RailTour";
import { TOOL_ICONS } from "./toolIcons";
import styles from "./Panel.module.css";

/**
 * Pages the rail opens as tabs, as any page opens beside the prose: Notes is the Compendium's
 * Notes section (the open scene's notes first), Freewrite its own page.
 */
const PAGE_BUTTONS = [
  { label: "Notes", line: NOTES_LINE, routeId: "compendium", sectionId: "notes", icon: StickyNote },
  { label: "Freewrite", line: FREEWRITE_LINE, routeId: "freewrite", sectionId: undefined, icon: NotebookPen },
];

/**
 * The side panel's rail down the right edge, mirroring the story strip on the left and there
 * whether the panel is open or not. The rail launches and the tabs hold (doc 24 D11): This
 * scene and each tool show in the panel from here without becoming tabs, then, a little
 * apart, the Assistant as the one filled button (its colour is its own, so it reads apart
 * from the tools). Choosing the one already showing folds the panel away.
 * While the panel is open its own controls sit at the top under the chevron (float or dock,
 * pop out), which leaves the tab strip to the tabs. In the pop-out window, which has no page
 * beside it, the rail is only the launchers.
 *
 * Its buttons are icons, so each names itself (doc 30 D8): a tip on hover and on keyboard
 * focus, and a one-time tour (`RailTour`) that labels them all at once.
 */
export default function PanelRail({ inWindow = false }: { inWindow?: boolean }) {
  const { showing, tabs, open, launch, openPage, setOpen, frame, toggleFloating, setFrame } = usePanelStore();
  const aiAvailable = useAIAvailable();
  const sessionCount = useAIStore((s) => s.sessions.length);
  const storyId = useStoryStore((s) => s.activeStory?.id);
  const tools = toolsFor(useStoryStore((s) => s.activeStory));
  // Re-render when the open node changes: This scene is named for its level.
  useStoryStore((s) => s.activeNode?.id);
  const shown = (l: Launcher) => (open || inWindow) && showing === launcherId(l);
  /** A page button is on while its page's tab is showing, on its section if it names one. */
  function pageShown(routeId: string, sectionId?: string): boolean {
    const tab = tabs.find((t) => t.id === pageTabId(routeId));
    if (!(open || inWindow) || showing !== tab?.id || tab.kind !== "page") return false;
    const route = findRoute(routeId);
    return !sectionId || (!!route && sectionAt(route, tab.path)?.id === sectionId);
  }

  function popOut() {
    const story = storyId ? `?story=${encodeURIComponent(storyId)}` : "";
    // A named window means a second click focuses the one that is open, not a third panel.
    const opened = window.open(`${AI_WINDOW_PATH}${story}`, "lorestudio-panel", "width=520,height=800");
    if (opened) setFrame("window");
  }
  const shortcut = formatCombo(SHORTCUTS.togglePanel.combo);

  /** Show it, or fold the panel away if it is the one already showing. */
  function choose(l: Launcher) {
    if (shown(l) && !inWindow) setOpen(false);
    else launch(l);
  }
  const cls = (l: Launcher, extra = "") =>
    [styles.railBtn, shown(l) ? styles.railBtnOn : "", extra].join(" ");
  const sceneLabel = sceneTabLabel();
  const rail = useRef<HTMLElement>(null);
  const tip = useHoverTip({ side: "left" });

  return (
    <aside
      ref={rail}
      className={`${styles.rail} ${inWindow ? styles.railInWindow : ""}`}
      aria-label="Side panel tools"
    >
      {tip.node}
      {!inWindow && <RailTour rail={rail} />}
      {!inWindow && (
        <button
          className={styles.railBtn}
          onClick={() => setOpen(!open)}
          {...tip.bind(`${open ? "Collapse" : "Expand"} the side panel (${shortcut})`)}
          aria-label={`${open ? "Collapse" : "Expand"} the side panel`}
          aria-expanded={open}
        >
          {open ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
        </button>
      )}
      {open && !inWindow && (
        <>
          <button
            className={styles.railBtn}
            onClick={toggleFloating}
            {...tip.bind(frame === "floating" ? "Dock to the side" : "Float over the page")}
            aria-label={frame === "floating" ? "Dock the side panel" : "Float the side panel"}
          >
            {frame === "floating" ? <PanelRight size={14} /> : <PictureInPicture2 size={14} />}
          </button>
          <button
            className={styles.railBtn}
            onClick={popOut}
            {...tip.bind("Open in its own window")}
            aria-label="Open the side panel in its own window"
          >
            <ExternalLink size={14} />
          </button>
        </>
      )}
      <div className={styles.railTabs}>
        <button
          className={cls("scene")}
          onClick={() => choose("scene")}
          {...tip.bind(`${sceneLabel}: ${SCENE_LINE}`)}
          data-rail-tour={`${sceneLabel}: ${SCENE_LINE}`}
          aria-label={sceneLabel}
          aria-pressed={shown("scene")}
        >
          <FileText size={15} />
        </button>
        {tools.map((tool) => {
          const Icon = TOOL_ICONS[tool];
          return (
            <Fragment key={tool}>
              <button
                className={cls(tool)}
                onClick={() => choose(tool)}
                {...tip.bind(toolLine(tool))}
                data-rail-tour={toolLine(tool)}
                aria-label={TOOL_LABELS[tool]}
                aria-pressed={shown(tool)}
              >
                <Icon size={15} />
              </button>
              {tool === "lorebook" &&
                PAGE_BUTTONS.map(({ label, line, routeId, sectionId, icon: PageIcon }) => {
                  const on = pageShown(routeId, sectionId);
                  return (
                    <button
                      key={routeId}
                      className={[styles.railBtn, on ? styles.railBtnOn : ""].join(" ")}
                      onClick={() => (on && !inWindow ? setOpen(false) : openPage(routeId, sectionId))}
                      {...tip.bind(line)}
                      data-rail-tour={line}
                      aria-label={label}
                      aria-pressed={on}
                    >
                      <PageIcon size={15} />
                    </button>
                  );
                })}
            </Fragment>
          );
        })}
        {aiAvailable && <span className={styles.railRule} aria-hidden />}
        {aiAvailable && (
          <button
            className={cls("assistant", styles.railAi)}
            onClick={() => choose("assistant")}
            {...tip.bind(ASSISTANT_LINE)}
            data-rail-tour={ASSISTANT_LINE}
            aria-label={`Assistant, ${sessionCount} ${sessionCount === 1 ? "session" : "sessions"}`}
            aria-pressed={shown("assistant")}
          >
            <Feather size={15} />
            {sessionCount > 0 && <span className={styles.railCount}>{sessionCount}</span>}
          </button>
        )}
      </div>
    </aside>
  );
}
