import { saveResponse } from "../lib/download";
import { localDay } from "../lib/writingToday";
import type { PaperSize, SheetPart } from "../types/characterSheet";
import { BASE, getToken } from "./request";

/** Save a character's printed sheet. The answer is a file, so it skips `request`'s JSON. */
export async function downloadCharacterSheet(
  characterId: string,
  parts: SheetPart[],
  paper: PaperSize,
): Promise<void> {
  const query = new URLSearchParams([...parts.map((p) => ["parts", p]), ["page_size", paper]]);
  const token = getToken();
  const res = await fetch(`${BASE}/characters/${characterId}/sheet?${query}`, {
    headers: {
      "X-Local-Day": localDay(Date.now()), // the date at the foot is the writer's, not the server's
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  // The server names the file in the encoded form, the only one that holds any alphabet.
  const name = (res.headers.get("Content-Disposition") ?? "").match(/filename\*=UTF-8''(\S+)/)?.[1];
  await saveResponse(res, name ? decodeURIComponent(name) : "character sheet.pdf");
}
