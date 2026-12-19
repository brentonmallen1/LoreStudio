import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Plus, Search, BookOpen, FileText, Link, File } from "lucide-react";
import { api } from "../../api/client";
import { useReloadOnUndo } from "../../hooks/useUndoRedo";
import type { CompendiumEntrySummary, CompendiumEntry } from "../../types";
import CompendiumEntryCard from "./CompendiumEntryCard";
import CompendiumCreateDialog from "./CompendiumCreateDialog";
import CompendiumEntryDetail from "./CompendiumEntryDetail";
import { sectionPath } from "../../lib/routes";
import styles from "./CompendiumPanel.module.css";
import { onSharedDelete } from "../../lib/series/shared";
import EmptyState from "../common/EmptyState";
import { EMPTY } from "../../lib/emptyStates";

interface Props {
  storyId: string;
  /** Add research: the Compendium's Add, which this list's empty state offers too. */
  onAdd: () => void;
  /** Hears of every edit and delete made here, so the Compendium's All and counts read again. */
  onChanged: () => void;
}

type FilterType = "all" | "note" | "url" | "document";

const FILTER_TABS: { id: FilterType; label: string; icon: React.ElementType }[] = [
  { id: "all", label: "All research", icon: BookOpen },
  { id: "note", label: "Research notes", icon: FileText },
  { id: "url", label: "Links", icon: Link },
  { id: "document", label: "Documents", icon: File },
];

/**
 * The Compendium's research (Everything filtered to Research): research notes, links and
 * documents, with their own narrower filter and search, and an entry's page when one is open.
 * The Compendium's header, filter and Add sit above it.
 */
export default function CompendiumPanel({ storyId, onAdd, onChanged }: Props) {
  const [entries, setEntries] = useState<CompendiumEntrySummary[]>([]);
  const [filter, setFilter] = useState<FilterType>("all");
  const [search, setSearch] = useState("");
  // The open entry is in the address (doc 13 P5), so the index and the side panel link to it.
  const { entryId } = useParams<{ entryId?: string }>();
  const navigate = useNavigate();
  const [loadedEntry, setSelectedEntry] = useState<CompendiumEntry | null>(null);
  const selectedEntry = entryId && loadedEntry?.id === entryId ? loadedEntry : null;
  const open = (id: string | null) =>
    navigate(sectionPath(storyId, "compendium", "research", id ?? undefined));
  const [editingEntry, setEditingEntry] = useState<CompendiumEntry | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  async function load() {
    const params = filter !== "all" ? { entry_type: filter } : {};
    const data = await api.listCompendiumEntries(storyId, params);
    setEntries(data);
  }

  useEffect(() => {
    load();
  }, [storyId, filter]);

  useEffect(() => {
    if (!entryId) return;
    api.getCompendiumEntry(entryId).then(setSelectedEntry, () => open(null));
  }, [entryId]); // eslint-disable-line react-hooks/exhaustive-deps

  useReloadOnUndo(["compendium_entry", "compendium_attachment", "series_element_member"], () => {
    load();
    if (selectedEntry)
      api.getCompendiumEntry(selectedEntry.id).then(setSelectedEntry, () => setSelectedEntry(null));
  });

  const displayed = search
    ? entries.filter((e) => {
        const q = search.toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          (e.url_title || "").toLowerCase().includes(q) ||
          e.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
    : entries;

  async function doDelete(id: string) {
    setPendingDeleteId(null);
    const said = onSharedDelete(id, entries.find((en) => en.id === id)?.title ?? "It");
    await api.deleteCompendiumEntry(id);
    said();
    setEntries((prev) => prev.filter((en) => en.id !== id));
    onChanged();
    if (selectedEntry?.id === id) open(null);
  }

  async function handleEdit(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    const full = await api.getCompendiumEntry(id);
    setEditingEntry(full);
  }

  function handleCardClick(id: string) {
    open(id);
  }

  function handleUpdated(updated: CompendiumEntry) {
    setEntries((prev) =>
      prev.map((e) =>
        e.id === updated.id
          ? { ...updated, attachment_count: updated.attachments.length, preview: previewOf(updated) }
          : e,
      ),
    );
    setEditingEntry(null);
    onChanged();
    if (selectedEntry?.id === updated.id) setSelectedEntry(updated);
  }

  if (selectedEntry && !editingEntry) {
    return (
      <CompendiumEntryDetail
        entry={selectedEntry}
        onBack={() => open(null)}
        onEdit={() => setEditingEntry(selectedEntry)}
        onDelete={async () => {
          const said = onSharedDelete(selectedEntry.id, selectedEntry.title);
          await api.deleteCompendiumEntry(selectedEntry.id);
          said();
          setEntries((prev) => prev.filter((e) => e.id !== selectedEntry.id));
          onChanged();
          open(null);
        }}
        onUpdated={(updated) => {
          setSelectedEntry(updated);
          setEntries((prev) =>
            prev.map((e) =>
              e.id === updated.id
                ? { ...updated, attachment_count: updated.attachments.length, preview: previewOf(updated) }
                : e,
            ),
          );
          onChanged();
        }}
        storyId={storyId}
      />
    );
  }

  // The entry the address names, until it loads: nothing, not the list under it.
  if (entryId && !editingEntry) return null;

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <div className={styles.toolbar}>
          <div className={styles.filters} role="group" aria-label="Show research">
            {FILTER_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`${styles.filterTab} ${filter === id ? styles.filterTabActive : ""}`}
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
              >
                <Icon size={12} aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <div className={styles.searchWrap}>
            <Search size={13} className={styles.searchIcon} aria-hidden />
            <input
              className={styles.searchInput}
              placeholder="Search research…"
              aria-label="Search research"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {displayed.length === 0 && !search && filter === "all" ? (
          <EmptyState
            copy={EMPTY.compendium}
            action={{ label: "Add research", icon: Plus, onClick: onAdd }}
          />
        ) : displayed.length === 0 ? (
          <div className={styles.empty}>
            <BookOpen size={36} className={styles.emptyIcon} />
            <div className={styles.emptyTitle}>No research matches</div>
            <p className={styles.emptyText}>Try a different filter or search term.</p>
          </div>
        ) : (
          <ul className={styles.list}>
            {displayed.map((entry) => (
              <CompendiumEntryCard
                key={entry.id}
                entry={entry}
                onClick={() => handleCardClick(entry.id)}
                onEdit={(e) => handleEdit(entry.id, e)}
                onDelete={(e) => {
                  e.stopPropagation();
                  setPendingDeleteId(entry.id);
                }}
                isPendingDelete={pendingDeleteId === entry.id}
                onConfirmDelete={() => doDelete(entry.id)}
                onCancelDelete={() => setPendingDeleteId(null)}
              />
            ))}
          </ul>
        )}
      </div>

      {editingEntry && (
        <CompendiumCreateDialog
          storyId={storyId}
          editing={editingEntry}
          onClose={() => setEditingEntry(null)}
          onCreated={handleUpdated}
        />
      )}
    </div>
  );
}

/** The list's preview for an entry edited here, the same rule the server uses. */
function previewOf(entry: CompendiumEntry): string {
  const source = entry.content || entry.url_description || entry.notes || "";
  const text = source
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length <= 180 ? text : `${text.slice(0, 180).replace(/\s+\S*$/, "")}…`;
}
