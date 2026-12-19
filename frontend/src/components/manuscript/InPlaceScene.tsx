import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { api } from "../../api/client";
import { useStoryStore } from "../../stores/storyStore";
import { useTakesStore } from "../../stores/takesStore";
import { toast } from "../../stores/toastStore";
import { noteWritingActivity } from "../../lib/writingToday";
import { loadScene, setLiveScene } from "../../lib/undo/sceneHistory";
import { contextsAt } from "../../lib/typing/context";
import { mentionIsOpen } from "../story/MentionDropdown";
import { slashIsOpen } from "../story/SlashCommandExtension";
import { editorExtensions } from "../editor/editorExtensions";
import { useSceneAutosave } from "../editor/useSceneAutosave";
import { useMentionDropdown } from "../editor/useMentionDropdown";
import { useSlashCommands } from "../editor/useSlashCommands";
import { useSceneDialogue } from "../editor/useSceneDialogue";
import MentionDropdown from "../editor/MentionDropdown";
import { SlashPicker } from "../editor/SlashPicker";
import DraftBanner from "../editor/DraftBanner";
import StatusCorner from "../editor/StatusCorner";
import editorStyles from "../editor/SceneEditor.module.css";
import styles from "./ManuscriptView.module.css";

/** Where the click that opened the scene landed, for the cursor to start there. */
export interface ClickPoint {
  x: number;
  y: number;
}

interface Props {
  sceneId: string;
  title: string;
  /** The text as the page shows it, on screen while the scene's own text is fetched. */
  html: string;
  at?: ClickPoint;
  /** Where the save light and its conflict choices go: the page's bottom right. */
  cornerHost: HTMLElement | null;
  onLeave: () => void;
}

function focusAt(editor: Editor, at?: ClickPoint) {
  const pos = at ? editor.view.posAtCoords({ left: at.x, top: at.y })?.pos : undefined;
  editor.commands.focus(pos ?? "end");
}

/**
 * One scene of the Manuscript written in place: the scene editor's extensions, pickers and
 * autosave (debounced, mirrored to the browser, saved from the stamp it was opened on, saved at
 * once when it is left), and its typing is the history ⌘Z reaches. The rest of the page stays
 * read-only. Escape leaves it.
 */
export default function InPlaceScene({ sceneId, title, html, at, cornerHost, onLeave }: Props) {
  const { activeNode, activeStory, characters, setCharacters, setActiveNode } = useStoryStore();
  const [ready, setReady] = useState(false);
  const editor = useEditor({
    shouldRerenderOnTransaction: true,
    extensions: editorExtensions("prose"),
    content: html,
    editable: false,
    editorProps: { attributes: { "aria-label": `Text of ${title || "this scene"}` } },
    onUpdate: ({ editor }) => {
      noteWritingActivity();
      autosaveRef.current?.handleUpdate(editor);
    },
  });
  const autosave = useSceneAutosave(editor);
  const autosaveRef = useRef(autosave);
  const onLeaveRef = useRef(onLeave);
  useEffect(() => {
    autosaveRef.current = autosave;
    onLeaveRef.current = onLeave;
  });
  const mention = useMentionDropdown({ editor, activeStory, characters, setCharacters });
  const { slash } = useSlashCommands({
    editor,
    format: "prose",
    openDialoguePicker: mention.openDialoguePicker,
    addNote: () => {},
    insertImage: () => {},
    textOnly: true,
  });
  const node = ready && activeNode?.id === sceneId ? activeNode : null;
  useSceneDialogue(editor, node?.id, node?.updated_at);

  // The page shows the text with its mentions tidied for reading: write in the scene's own.
  // It is the scene's prose that is written here, the take that counts, as the page shows.
  useEffect(() => {
    if (!editor) return;
    let live = true;
    useTakesStore.getState().reset(sceneId);
    api.getNode(sceneId).then(
      (full) => {
        if (!live || editor.isDestroyed) return;
        setActiveNode(full);
        loadScene(editor, full.content ?? "", { nodeId: full.id });
        editor.setEditable(true, false);
        focusAt(editor, at);
        setReady(true);
      },
      () => {
        if (!live) return;
        toast.error("Could not open this scene to write in");
        onLeaveRef.current();
      },
    );
    return () => {
      live = false;
    };
  }, [editor, sceneId]); // eslint-disable-line react-hooks/exhaustive-deps

  // This editor's typing is a history ⌘Z reaches from anywhere in the story (doc 23 P5b).
  useEffect(() => {
    if (!editor || !ready) return;
    const flush = () => autosaveRef.current?.flush() ?? Promise.resolve();
    setLiveScene({ editor, nodeId: sceneId, title, flush });
  }, [editor, ready, sceneId, title]);
  useEffect(() => () => setLiveScene(null), [editor]);

  return (
    <div
      data-editing-scene={sceneId}
      onKeyDownCapture={(e) => {
        // An open picker takes Escape first (ProseMirror cancels every Escape after this). The save
        // light's corner is elsewhere on the page, though React carries its keys through here.
        if (e.key !== "Escape" || mentionIsOpen() || slashIsOpen()) return;
        if (e.currentTarget.contains(e.target as Node)) onLeave();
      }}
    >
      {/* Only this scene's draft: before its text is in, the store can still hold another scene. */}
      {node && autosave.pendingDraft?.nodeId === sceneId && <DraftBanner autosave={autosave} />}
      <div className={`${editorStyles.editorWrap} ${styles.editing}`}>
        <EditorContent editor={editor} />
      </div>
      <SlashPicker slash={slash} />
      <MentionDropdown mention={mention} />
      {node &&
        cornerHost &&
        createPortal(
          <StatusCorner
            node={node}
            autosave={autosave}
            wordCount={autosave.wordCount}
            contexts={editor ? contextsAt(editor.state, "prose") : ["anywhere"]}
          />,
          cornerHost,
        )}
    </div>
  );
}
