/** A part of a character's printed sheet (backend/app/schemas/character_sheet.py). */
export type SheetPart =
  | "key_facts"
  | "looks"
  | "background"
  | "wants"
  | "relationships"
  | "arc"
  | "hides"
  | "identity"
  | "own_words"
  | "planning";

export type PaperSize = "letter" | "a4";
