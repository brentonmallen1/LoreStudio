import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { api } from "../../api/client";
import { indexRows, rowKind, rowPath, type IndexRow } from "../../lib/compendium";
import { loadKind, saveKind, shownKind } from "../../lib/kindFilter";
import { kindHost, sectionPath } from "../../lib/routes";
import { useReloadOnUndo } from "../../hooks/useUndoRedo";
import { useKindAddress } from "../../hooks/useKindAddress";
import type { PageProps } from "../../pages/routeElements";
import MediaPage from "../../pages/MediaPage";
import KindFilter from "../common/KindFilter";
import EmptyState from "../common/EmptyState";
import { EMPTY } from "../../lib/emptyStates";
import PageHeader, { type PrimaryAction } from "../layout/PageHeader";
import CompendiumAll from "./CompendiumAll";
import CompendiumPanel from "./CompendiumPanel";
import { useCompendiumAdd, type AddKind } from "./useCompendiumAdd";
import styles from "./CompendiumIndex.module.css";

const KINDS = kindHost("compendium", "research")?.kinds ?? [];
const KIND_IDS = KINDS.map((k) => k.id);

/** With a kind chosen, the Add button makes that kind first; the caret offers the rest. */
const FIRST: Record<string, { label: string; kind: AddKind }> = {
  research: { label: "Add research", kind: "note" },
  images: { label: "Add image", kind: "image" },
  diagrams: { label: "Add diagram", kind: "diagram" },
};

/**
 * The Compendium's Everything (doc 13 P5): research, images and diagrams, once three sections,
 * now its kinds behind one filter (places audit, idea 3). All lists every kind under its own
 * heading with one search; a kind shows its own list, and an open entry shows its own page. The
 * kind is in the address (`?kind=`, which old addresses and the palette use) and the last one
 * chosen is remembered for the story. One Add makes any of them.
 */
export default function CompendiumIndex({ storyId }: PageProps) {
  const { entryId } = useParams<{ entryId?: string }>();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const kind = shownKind(params.get("kind"), entryId, loadKind("compendium", storyId), KIND_IDS);
  useKindAddress(kind, entryId, sectionPath(storyId, "compendium", "everything"));
  const [rows, setRows] = useState<IndexRow[] | null>(null);
  const [q, setQ] = useState("");
  // Bumped after an Add, so the kind's own list reads again with the new thing in it.
  const [version, setVersion] = useState(0);
  const { add, items, uploading, dialogs } = useCompendiumAdd(storyId, (to) => {
    setVersion((v) => v + 1);
    navigate(to);
  });

  const load = () =>
    Promise.all([api.listCompendiumEntries(storyId, {}), api.listAssets(storyId), api.listDiagrams(storyId)])
      .then(([e, a, d]) => setRows(indexRows(e, a, d)))
      .catch(() => setRows([]));
  // Read again on every kind and entry change too: this page stays mounted across them, and a
  // delete, rename or upload made in a kind's own view must reach All and the counts.
  useEffect(() => {
    void load();
  }, [storyId, version, kind, entryId]); // eslint-disable-line react-hooks/exhaustive-deps
  useReloadOnUndo(
    ["compendium_entry", "compendium_attachment", "story_asset", "diagram", "series_element_member"],
    () => void load(),
  );

  // The palette's "New compendium entry" (`?new=1`): the research dialog, once.
  useEffect(() => {
    if (params.get("new") !== "1") return;
    add("note");
    setParams(
      (p) => {
        p.delete("new");
        return p;
      },
      { replace: true },
    );
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  // An entry named without its kind (an old link): open it under its kind once the rows say which.
  const found = entryId && !kind ? rows?.find((r) => r.id === entryId) : undefined;
  useEffect(() => {
    if (found) navigate(rowPath(storyId, found), { replace: true });
  }, [found, storyId, navigate]);

  function choose(next: string | null) {
    if (next === kind) return;
    saveKind("compendium", storyId, next);
    navigate(sectionPath(storyId, "compendium", next ?? "everything"));
  }

  const body =
    kind === "research" ? (
      <CompendiumPanel
        key={version}
        storyId={storyId}
        onAdd={() => add("note")}
        onChanged={() => void load()}
      />
    ) : kind === "images" || kind === "diagrams" ? (
      <MediaPage key={`${kind}:${version}`} kind={kind} onChanged={() => void load()} />
    ) : null;

  // An open entry is its own page, with its own way back.
  if (entryId && body)
    return (
      <>
        {body}
        {dialogs}
      </>
    );

  const meta = KINDS.find((k) => k.id === kind);
  const first = kind ? FIRST[kind] : undefined;
  const primary: PrimaryAction = first
    ? {
        label: first.label,
        icon: Plus,
        onClick: () => add(first.kind),
        disabled: first.kind === "image" && uploading,
        menu: items,
        menuLabel: "Other things to add",
      }
    : { label: "Add", icon: Plus, menu: items };
  const count = (id: string) => rows?.filter((r) => rowKind(r.kind) === id).length;

  return (
    <div className={styles.page}>
      <PageHeader
        title="Compendium"
        intro={meta?.purpose}
        summary={
          kind ? undefined : rows ? `${rows.length} things that inform the story, newest first` : "Gathering…"
        }
        primary={primary}
        aside={
          <>
            {uploading && <span className={styles.uploading}>Uploading…</span>}
            {!kind && (
              <label className={styles.search}>
                <Search size={13} aria-hidden />
                <input
                  type="search"
                  placeholder="Search the Compendium…"
                  aria-label="Search the Compendium"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
            )}
          </>
        }
        chips={
          <KindFilter
            kinds={KINDS.map((k) => ({ ...k, count: count(k.id) }))}
            value={kind}
            onChange={choose}
            allCount={rows?.length}
            label="Show in the Compendium"
          />
        }
      />
      {body ?? (
        <div className={styles.scroll}>
          <div className={styles.column}>
            {rows && rows.length === 0 && (
              <EmptyState
                copy={EMPTY.compendium}
                action={{ label: "Add research", icon: Plus, onClick: () => add("note") }}
              />
            )}
            {rows && <CompendiumAll storyId={storyId} rows={rows} kinds={KINDS} query={q} />}
          </div>
        </div>
      )}
      {dialogs}
    </div>
  );
}
