import type { Schema } from "@tiptap/pm/model";
import type { StoryFormat } from "../../types";
import { SHORTCUTS, formatCombo } from "../../lib/keyboard/shortcuts";

/**
 * The formatting the selection toolbar offers: only marks the prose keeps all the way to the
 * page. The manuscript goes to pandoc as HTML, which reads `<strong>`, `<em>` and `<s>` into
 * DOCX, ODT, EPUB, Markdown and HTML, and the PDF draws them. Underline is not in the prose
 * (starterKit.ts leaves it out) and inline code is not a writer's mark, so neither is offered.
 */
export const FORMAT_MARKS = [
  { mark: "bold", label: "Bold", shortcut: "bold" },
  { mark: "italic", label: "Italic", shortcut: "italic" },
  { mark: "strike", label: "Strikethrough", shortcut: "strike" },
] as const;

export type FormatMark = (typeof FORMAT_MARKS)[number];

/**
 * What the toolbar shows for this editor: nothing while the writer has it off, nothing in a
 * script (a screenplay or play prints each element in its own fixed style, and its exports
 * keep the words only), else each mark the editor's schema has.
 */
export function formatMarksFor(schema: Schema, format: StoryFormat, on: boolean): FormatMark[] {
  if (!on || format !== "prose") return [];
  return FORMAT_MARKS.filter((m) => m.mark in schema.marks);
}

/** "Bold (⌘B)": the tooltip names the key from the shortcut table. */
export function formatTitle(m: FormatMark): string {
  return `${m.label} (${formatCombo(SHORTCUTS[m.shortcut].combo)})`;
}
