/**
 * True full screen for writing: the browser's Fullscreen API on the whole page, beside focus
 * mode (which hides LoreStudio's own chrome). Not offered where the API is not (the desktop
 * app's window has its own full-screen button).
 */
export function canFullscreen(): boolean {
  return typeof document !== "undefined" && !!document.fullscreenEnabled;
}

export function isFullscreen(): boolean {
  return typeof document !== "undefined" && !!document.fullscreenElement;
}

/** Enter full screen, or leave it; a refusal (no user gesture, a policy) is left quiet. */
export async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    /* the browser said no: nothing to undo */
  }
}
