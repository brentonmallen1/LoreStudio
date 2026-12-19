import { isModClick, modClickLabel } from "../../lib/keyboard/shortcuts";
import { entityPresence } from "../../lib/panel/presence";
import { EMPTY } from "../../lib/emptyStates";
import { sectionPath } from "../../lib/routes";
import { usePanelStore } from "../../stores/panelStore";
import { useStoryStore } from "../../stores/storyStore";
import type { Character, Location, PlotThread } from "../../types";
import { LOREBOOK_KINDS, type LorebookKind } from "../../types/panel";
import EmptyState from "../common/EmptyState";
import { entityColor } from "./entityColor";
import styles from "./Panel.module.css";

type Kind = Exclude<LorebookKind, "all">;

const ENTITY = { characters: "character", places: "location", threads: "thread" } as const;
const LABEL: Record<Kind, string> = { characters: "Characters", places: "Places", threads: "Threads" };
/** Where each kind is kept: Characters and Places in the Lorebook, Threads in Promises. */
const HOME: Record<Kind, [string, string]> = {
  characters: ["lorebook", "characters"],
  places: ["lorebook", "places"],
  threads: ["promises", "threads"],
};

/**
 * The rail's Lorebook (places audit, idea 7): the story's characters, places and threads in one
 * list, with a switch at the top for one kind. It starts on All, a heading per kind, so nothing
 * needs a click to find; the switch is remembered per story. A row opens its sheet as a tab.
 */
export default function LorebookTool() {
  const { activeStory, activeNode, structure, sceneCast, characters, locations, threads } = useStoryStore();
  const { openEntity, setHighlight, tabs, lorebookKind, setLorebookKind } = usePanelStore();
  if (!activeStory) return null;
  const openIds = new Set(tabs.filter((t) => t.kind === "entity").map((t) => t.id));
  const rows: Record<
    Kind,
    { id: string; title: string; meta?: string | null; entity: Character | Location | PlotThread }[]
  > = {
    characters: characters.map((c) => ({ id: c.id, title: c.name, meta: c.role, entity: c })),
    places: locations.map((l) => ({ id: l.id, title: l.name, meta: l.location_type, entity: l })),
    threads: threads.map((t) => ({ id: t.id, title: t.name, meta: t.status, entity: t })),
  };
  const kinds: Kind[] = lorebookKind === "all" ? ["characters", "places", "threads"] : [lorebookKind];
  const count = (k: LorebookKind) =>
    k === "all" ? rows.characters.length + rows.places.length + rows.threads.length : rows[k].length;

  return (
    <>
      <section className={styles.section}>
        <div className={styles.chips} role="radiogroup" aria-label="Show">
          {LOREBOOK_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={lorebookKind === k.id}
              className={`${styles.chip} ${lorebookKind === k.id ? styles.chipCurrent : ""}`}
              onClick={() => setLorebookKind(k.id)}
            >
              {k.label} {count(k.id)}
            </button>
          ))}
        </div>
        {/* What the dots are, on the page (doc 30 D8). */}
        {kinds.some((k) => rows[k].length > 0) && (
          <p className={styles.listKey}>
            Each dot is its color in the strip and on its tab. Point at one, or reach it with Tab, to mark its
            scenes in the strip.
          </p>
        )}
      </section>
      {kinds.map((k) => {
        const kind = ENTITY[k];
        return (
          <section key={k} className={styles.section} aria-label={LABEL[k]}>
            <h4 className={styles.heading}>{LABEL[k]}</h4>
            {rows[k].length === 0 ? (
              <EmptyState
                copy={EMPTY[k]}
                size="small"
                action={{ label: `Open ${LABEL[k]}`, to: sectionPath(activeStory.id, ...HOME[k]) }}
              />
            ) : (
              <div className={styles.list}>
                {rows[k].map((row) => {
                  const onPage = entityPresence(
                    kind,
                    row.entity,
                    activeNode,
                    structure,
                    sceneCast,
                    characters,
                  ).onPage;
                  const open = openIds.has(`entity:${kind}:${row.id}`);
                  const lit = { kind, id: row.id, name: row.title };
                  return (
                    <button
                      key={row.id}
                      className={styles.row}
                      title={`${modClickLabel()} to open it as a tab and stay on this list`}
                      // ⌘-click opens it behind, so several can be opened without leaving the list.
                      onClick={(e) => openEntity(kind, row.id, row.title, isModClick(e))}
                      onAuxClick={(e) => {
                        if (e.button === 1) openEntity(kind, row.id, row.title, true);
                      }}
                      onMouseEnter={() => setHighlight(lit)}
                      onMouseLeave={() => setHighlight(null)}
                      onFocus={() => setHighlight(lit)}
                      onBlur={() => setHighlight(null)}
                    >
                      <span
                        className={styles.tabDot}
                        style={{ background: entityColor(kind, row.id) }}
                        aria-hidden
                      />
                      <span className={styles.rowText}>
                        <span className={styles.rowTitle} title={row.title}>
                          {row.title}
                        </span>
                        {row.meta && <span className={styles.rowMeta}>{row.meta}</span>}
                      </span>
                      {onPage && <span className={styles.tag}>on this page</span>}
                      {open && <span className={styles.rowMeta}>open</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
