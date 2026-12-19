/**
 * The Scene sheet's pages (doc 24 D19), in the order of its tabs. The page is in the address
 * (`#notes`), so a line in the This scene tab or the palette opens the sheet on it.
 */
export type SheetPage = "plan" | "promises" | "notes" | "findings" | "images" | "facts";

export const SHEET_PAGES: { id: SheetPage; label: string }[] = [
  { id: "plan", label: "The plan" },
  { id: "promises", label: "Promises" },
  { id: "notes", label: "Notes" },
  { id: "findings", label: "Findings" },
  { id: "images", label: "Images" },
  { id: "facts", label: "Who, where, when" },
];

/**
 * Old addresses of pages that moved: the scene's links are on Promises, and the Assistant page
 * (Who is here, Analyze for discoveries) is part of Who, where, when.
 */
const MOVED: Record<string, SheetPage> = { links: "promises", assistant: "facts" };

/** The page an address names; anything unknown is The plan. */
export function sheetPageOf(hash: string): SheetPage {
  const id = hash.replace(/^#/, "");
  if (id in MOVED) return MOVED[id];
  return SHEET_PAGES.find((p) => p.id === id)?.id ?? "plan";
}
