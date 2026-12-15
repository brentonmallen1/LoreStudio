import { serverTime } from "../../lib/serverDate";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { api, ApiError } from "../../api/client";
import type { StructureNode } from "../../types";
import { useStoryStore } from "../../stores/storyStore";
import { useProposalsStore } from "../../stores/proposalsStore";
import { clearDraft, loadDraft, saveDraft, type Draft } from "../../lib/draftBuffer";
import { countWordsClean } from "./segmentMeta";
import { refused } from "../plan/useAutosaveField";
import { SCENES_REWRITTEN_EVENT } from "../../lib/sceneEvents";
import { loadScene, patchScene } from "../../lib/undo/sceneHistory";
import { takesApi } from "../../api/takes";
import { editingTake, useTakesStore } from "../../stores/takesStore";
import type { SceneTake } from "../../types/takes";

/** `refused`: the server said no to this save (too large, not allowed); it is not retried. */
export type SaveState = "idle" | "unsaved" | "saving" | "saved" | "offline" | "conflict" | "refused";

/**
 * A save refused because what it saves over changed since it was loaded (another window, an
 * undo, a replace): the scene's prose as it now stands, or a take that does not count's.
 */
export type SaveConflict = { node: StructureNode; take?: undefined } | { take: SceneTake; node?: undefined };

const SAVE_DEBOUNCE_MS = 1200;
const SAVED_FLASH_MS = 2000;
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000];
/** A request kept alive past the page's close may carry at most 64 KB; leave room for the rest. */
const KEEPALIVE_MAX_CHARS = 60_000;

/**
 * Debounced content autosave, live word count, and the two ways a save can go
 * wrong: the server refusing because the scene changed elsewhere (409 conflict),
 * and the network being unreachable (offline, retried with backoff). Every
 * keystroke also lands in the local draft buffer so a crashed tab loses nothing.
 */
export function useSceneAutosave(editor: Editor | null) {
  const { activeNode, activeStory, setActiveNode } = useStoryStore();
  const discoverIn = useProposalsStore((s) => s.discoverIn);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [conflict, setConflict] = useState<SaveConflict | null>(null);
  /** Why the server refused the last save, while `saveState` is "refused". */
  const [refusal, setRefusal] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<Draft | null>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  /** What was typed last, and where it saves: the scene's prose, or a take that does not count. */
  const lastContentRef = useRef<{ nodeId: string; content: string; takeId: string | null } | null>(null);
  const saveStateRef = useRef<SaveState>("idle");
  const inflightRef = useRef<Promise<void> | null>(null);
  /**
   * Each take's `updated_at` as this editor's text stands on it, sent with its save as the
   * scene's sends `activeNode.updated_at`. It moves on only with a save, Take theirs or the take
   * being laid in again (`laidIn`), never with the takes merely being read again, so typing
   * that waits to save still meets a newer copy as a conflict.
   */
  const takeStampsRef = useRef(new Map<string, string>());
  /**
   * Each scene's `updated_at` as it was last loaded or saved here, so typing saved after its
   * scene was left (switching scenes, closing the editor) still sends the stamp it began on.
   */
  const sceneStampsRef = useRef(new Map<string, string>());
  useEffect(() => {
    saveStateRef.current = saveState;
  });
  useEffect(() => {
    if (activeNode) sceneStampsRef.current.set(activeNode.id, activeNode.updated_at);
  }, [activeNode?.id, activeNode?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  // Word count: seeded from the stored value, kept live by handleUpdate.
  const [countedNodeId, setCountedNodeId] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);
  const wordCount = activeNode && countedNodeId === activeNode.id ? liveCount : (activeNode?.word_count ?? 0);

  /**
   * Offer a draft newer than what the server has: the scene's (keyed by its id), or a take's
   * that does not count (keyed "take:<id>"). Returns a canceller for an effect.
   */
  function checkDraft(key: string, serverContent: string, updatedAt: string): () => void {
    // Compared as instants: read as local time, the server copy looked hours newer than
    // any draft west of Greenwich, and the draft was cleared instead of offered.
    const serverSavedAt = serverTime(updatedAt);
    let cancelled = false;
    loadDraft(key).then((draft) => {
      if (cancelled) return;
      if (draft && draft.content !== serverContent && draft.savedAt > serverSavedAt) setPendingDraft(draft);
      else if (draft) clearDraft(key);
    });
    return () => {
      cancelled = true;
    };
  }

  // On entering a node, look for a draft newer than what the server has.
  useEffect(() => {
    if (!activeNode) return;
    return checkDraft(activeNode.id, activeNode.content ?? "", activeNode.updated_at);
  }, [activeNode?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // A scene rewritten from outside the editor (quote conversion, replace, undo). With
  // nothing unsaved here, lay the new text in, outside the editor's history, so ⌘Z still
  // reaches the typing around it. With unsaved typing, leave both alone: its save meets
  // the server's newer copy and asks Keep mine / Take theirs, so neither the typing nor
  // the rewrite is dropped without the author choosing. (Undo saves first: see `flush`.)
  useEffect(() => {
    function onRewritten(event: Event) {
      const { nodeIds } = (event as CustomEvent<{ nodeIds: string[] }>).detail;
      const node = useStoryStore.getState().activeNode;
      if (!editor || !node || !nodeIds.includes(node.id)) return;
      if (["unsaved", "saving", "offline", "conflict", "refused"].includes(saveStateRef.current)) return;
      // A scene with takes may be showing one that does not count: its takes lay the text in.
      if (useTakesStore.getState().nodeId === node.id && useTakesStore.getState().takes.length) return;
      api.getNode(node.id).then((fresh) => {
        if (useStoryStore.getState().activeNode?.id !== fresh.id) return;
        setActiveNode(fresh);
        patchScene(editor, fresh.content ?? "", fresh.id);
        clearDraft(fresh.id);
      });
    }
    window.addEventListener(SCENES_REWRITTEN_EVENT, onRewritten);
    return () => window.removeEventListener(SCENES_REWRITTEN_EVENT, onRewritten);
  }, [editor, setActiveNode]);

  /** Stored HTML as text, for counting a draft the editor is not showing. */
  function htmlText(html: string): string {
    const doc = new DOMParser().parseFromString(
      html.replace(/<\/(p|h[1-6]|li|blockquote|div)>|<br\s*\/?>/gi, "$&\n"),
      "text/html",
    );
    return doc.body.textContent ?? "";
  }

  function persist(
    nodeId: string,
    content: string,
    force: boolean,
    takeId: string | null,
    keepalive = false,
  ): Promise<void> {
    const saving = save(nodeId, content, force, takeId, keepalive).finally(() => {
      if (inflightRef.current === saving) inflightRef.current = null;
    });
    inflightRef.current = saving;
    return saving;
  }

  /**
   * Save to the scene's prose, or to a take that does not count (doc 29 D7), the scene then
   * untouched. Either sends the stamp it was loaded with unless `force` (Keep mine), and either
   * meets a newer copy as a conflict.
   */
  async function save(
    nodeId: string,
    content: string,
    force: boolean,
    takeId: string | null,
    keepalive: boolean,
  ) {
    // The scene may have been left since this was typed: it still saves, from its own stamp.
    const node = useStoryStore.getState().activeNode;
    const stillOpen = node?.id === nodeId;
    const stamp = stillOpen ? node.updated_at : sceneStampsRef.current.get(nodeId);
    const init = keepalive && content.length < KEEPALIVE_MAX_CHARS ? { keepalive: true } : {};
    setSaveState("saving");
    saveStateRef.current = "saving";
    const count = countWordsClean(
      editor && editor.getHTML() === content ? editor.getText() : htmlText(content),
    );
    try {
      if (takeId) {
        const expected = takeStampsRef.current.get(takeId) ?? stampOf(nodeId, takeId);
        const saved = await takesApi.write(takeId, {
          content,
          word_count: count,
          ...(force || !expected ? {} : { expected_updated_at: expected }),
        });
        takeStampsRef.current.set(takeId, saved.updated_at);
        useTakesStore.getState().saved(saved);
      } else {
        const updated = await api.updateNode(
          nodeId,
          {
            content,
            word_count: count,
            ...(force || !stamp ? {} : { expected_updated_at: stamp }),
          },
          init,
        );
        sceneStampsRef.current.set(nodeId, updated.updated_at);
        const current = useStoryStore.getState().activeNode;
        if (current && current.id === nodeId) {
          setActiveNode({
            ...current,
            content,
            word_count: updated.word_count,
            updated_at: updated.updated_at,
          });
        }
      }
      await clearDraft(takeId ? `take:${takeId}` : nodeId);
      setConflict(null);
      settled();
      if (stillOpen && !takeId && activeStory?.discovery_enabled && activeStory?.discovery_auto_analyze) {
        discoverIn(node.story_id, nodeId).catch(() => {});
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(err.detail as SaveConflict);
        setSaveState("conflict");
        return;
      }
      // A refusal is not trouble reaching the server: asking again would only be refused again.
      // The text stays in the editor and the local draft; the next change tries again.
      if (refused(err)) {
        setRefusal((err as ApiError).message);
        setSaveState("refused");
        saveStateRef.current = "refused";
        return;
      }
      retry(() => persist(nodeId, content, force, takeId));
    }
  }

  /** The take's stamp as the takes were last read, for typing that began before it was laid in. */
  function stampOf(nodeId: string, takeId: string): string | undefined {
    const { nodeId: id, takes } = useTakesStore.getState();
    return id === nodeId ? takes.find((t) => t.id === takeId)?.updated_at : undefined;
  }

  /** A take was laid in the editor as the server has it: typing in it saves on from its stamp. */
  function laidIn(take: SceneTake | null) {
    if (take) takeStampsRef.current.set(take.id, take.updated_at);
  }

  function settled() {
    retryCountRef.current = 0;
    setSaveState("saved");
    saveStateRef.current = "saved";
    if (savedTimeoutRef.current) clearTimeout(savedTimeoutRef.current);
    savedTimeoutRef.current = setTimeout(() => setSaveState("idle"), SAVED_FLASH_MS);
  }

  /** Network or server trouble: keep the draft, retry with backoff. */
  function retry(again: () => void) {
    setSaveState("offline");
    const delay = RETRY_DELAYS_MS[Math.min(retryCountRef.current, RETRY_DELAYS_MS.length - 1)];
    retryCountRef.current += 1;
    saveTimeoutRef.current = setTimeout(again, delay);
  }

  function handleUpdate(ed: Editor) {
    const node = useStoryStore.getState().activeNode;
    if (!node) return;
    const content = ed.getHTML();
    // Where it saves is decided as it is typed: a switch of take after this still saves it here.
    const take = editingTake(node.id);
    const takeId = take?.id ?? null;
    // Typing that began before the take was laid in saves on from the stamp it began on.
    if (take && !takeStampsRef.current.has(take.id)) laidIn(take);
    lastContentRef.current = { nodeId: node.id, content, takeId };
    recount(ed);
    setSaveState("unsaved");
    saveStateRef.current = "unsaved";
    saveDraft(takeId ? `take:${takeId}` : node.id, content);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    retryCountRef.current = 0;
    saveTimeoutRef.current = setTimeout(() => persist(node.id, content, false, takeId), SAVE_DEBOUNCE_MS);
  }

  /** Count what the editor holds now: after typing, or after another take is laid in. */
  function recount(ed: Editor) {
    const node = useStoryStore.getState().activeNode;
    if (!node) return;
    setLiveCount(countWordsClean(ed.getText()));
    setCountedNodeId(node.id);
  }

  /**
   * Save now what is waiting to be saved, and wait for a save under way: the undo timeline
   * calls this before the server undoes, so the server's copy of this scene is current.
   */
  async function flush(keepalive = false) {
    const last = lastContentRef.current;
    if (saveTimeoutRef.current && last && saveStateRef.current === "unsaved") {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
      await persist(last.nodeId, last.content, false, last.takeId, keepalive);
    } else if (inflightRef.current) {
      await inflightRef.current;
    }
  }

  // Typing still waiting out its pause is saved the moment it would be left behind: on a
  // switch to another scene, when the editor closes, and when the tab is hidden or closed
  // (then in a request that outlives the page). The local draft stays until a save lands.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    return () => {
      void flushRef.current();
    };
  }, [activeNode?.id]);
  useEffect(() => {
    const onHide = () => void flushRef.current(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHide();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  /** Conflict: overwrite the server with what is in the editor. */
  function keepMine() {
    const last = lastContentRef.current;
    if (!last) return;
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    persist(last.nodeId, last.content, true, last.takeId);
  }

  /** Conflict: adopt the server's version and drop local edits. */
  function takeTheirs() {
    if (!conflict) return;
    if (conflict.take) {
      const take = conflict.take;
      laidIn(take);
      useTakesStore.getState().saved(take);
      // Laid in only while the editor shows that take: a switch since leaves the editor alone.
      if (editor && editingTake(take.node_id)?.id === take.id) loadScene(editor, take.content);
      clearDraft(`take:${take.id}`);
    } else {
      setActiveNode(conflict.node);
      if (editor) loadScene(editor, conflict.node.content ?? "");
      clearDraft(conflict.node.id);
    }
    setConflict(null);
    setSaveState("idle");
  }

  /** Unsaved draft found for this node: load it into the editor (it saves normally afterwards). */
  function restoreDraft() {
    if (!pendingDraft || !editor) return;
    loadScene(editor, pendingDraft.content, { emitUpdate: true });
    setPendingDraft(null);
  }

  function discardDraft() {
    if (pendingDraft) clearDraft(pendingDraft.nodeId);
    setPendingDraft(null);
  }

  /** What this editor would save: for comparing with the other copy in a conflict. */
  function mine(): string | null {
    return lastContentRef.current?.content ?? null;
  }

  return {
    saveState,
    refusal,
    mine,
    wordCount,
    handleUpdate,
    flush,
    conflict,
    keepMine,
    takeTheirs,
    pendingDraft,
    restoreDraft,
    discardDraft,
    checkDraft,
    recount,
    laidIn,
  };
}

export type AutosaveState = ReturnType<typeof useSceneAutosave>;
