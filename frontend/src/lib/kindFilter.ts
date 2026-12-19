/**
 * A section whose kinds were once sections of their own (Lorebook › World) shows them behind
 * one filter. The kind is in the address (`?kind=systems`) so links and the palette open it;
 * without one, the kind last chosen in this story, kept per device like other window layout
 * (frontend CLAUDE.md). Nothing chosen yet is All: every kind under its own heading.
 */

const key = (scope: string, storyId: string) => `ls_kind_${scope}_${storyId}`;

/** The kind last chosen in this story, or null for All (or when site data is blocked). */
export function loadKind(scope: string, storyId: string): string | null {
  try {
    return localStorage.getItem(key(scope, storyId));
  } catch {
    return null;
  }
}

/** Remember a choice; null is All. */
export function saveKind(scope: string, storyId: string, kind: string | null): void {
  try {
    if (kind) localStorage.setItem(key(scope, storyId), kind);
    else localStorage.removeItem(key(scope, storyId));
  } catch {
    // Site data blocked: the choice lasts until the page is left.
  }
}

/**
 * Which kind to show, or null for All: the one the address asks for; else All when the address
 * names an entry without its kind (All finds the entry and opens it under its kind); else the
 * one remembered. A kind the section does not have is ignored.
 */
export function shownKind(
  asked: string | null,
  entryId: string | undefined,
  remembered: string | null,
  kinds: readonly string[],
): string | null {
  if (asked && kinds.includes(asked)) return asked;
  if (entryId) return null;
  return remembered && kinds.includes(remembered) ? remembered : null;
}
