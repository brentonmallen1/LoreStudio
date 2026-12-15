import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { useWritingComfortStore } from "../../stores/writingComfortStore";

/** Where the line being written is held: this share of the way down the scrolling area. */
export const WRITING_LINE = 0.45;

/** The nearest ancestor that scrolls, or the page itself. */
function scroller(el: HTMLElement): HTMLElement {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight)
      return node;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** How far to scroll so the caret sits on the writing line: positive scrolls down. */
export function typewriterOffset(caretTop: number, areaTop: number, areaHeight: number): number {
  return caretTop - (areaTop + areaHeight * WRITING_LINE);
}

function holdCaret(view: EditorView) {
  const { head } = view.state.selection;
  let caret: { top: number };
  try {
    caret = view.coordsAtPos(head);
  } catch {
    return;
  }
  const area = scroller(view.dom as HTMLElement);
  const isPage = area === document.scrollingElement || area === document.documentElement;
  const top = isPage ? 0 : area.getBoundingClientRect().top;
  const height = isPage ? window.innerHeight : area.clientHeight;
  const by = typewriterOffset(caret.top, top, height);
  if (Math.abs(by) > 2) area.scrollBy({ top: by });
}

/**
 * Typewriter scrolling: while it is on, typing or moving the caret by keyboard keeps the line
 * being written at the same height on screen, the page moving under it. A click puts the caret
 * where you clicked and leaves the page where it is.
 */
export const TypewriterExtension = Extension.create({
  name: "typewriter",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("typewriter"),
        view: () => ({
          update: (view, prev) => {
            if (!useWritingComfortStore.getState().typewriter || !view.hasFocus()) return;
            if (view.state.selection.eq(prev.selection) && view.state.doc.eq(prev.doc)) return;
            if (lastWasPointer) return;
            holdCaret(view);
          },
        }),
        appendTransaction: (trs) => {
          lastWasPointer = trs.some((tr) => tr.getMeta("pointer"));
          return null;
        },
      }),
    ];
  },
});

/** Whether the latest change came from the mouse: set as transactions apply, read on update. */
let lastWasPointer = false;
