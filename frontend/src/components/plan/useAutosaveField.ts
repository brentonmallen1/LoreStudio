import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { toast } from "../../stores/toastStore";

/** How long to wait before trying a failed save again: soon, then less often. */
const RETRY_MS = [5_000, 15_000, 30_000];

/** A refusal from the server (bad input, not allowed), as against trouble reaching it. */
export function refused(err: unknown): boolean {
  return err instanceof ApiError && err.status >= 400 && err.status < 500 && ![408, 429].includes(err.status);
}

export type FieldSaveState = "idle" | "saving" | "saved" | "failed";

/**
 * A text field that saves itself a moment after the author stops typing, and on unmount,
 * so leaving a step never drops the last words. Key the component by what it edits: the
 * initial value is read once.
 *
 * A save that fails says so (one toast) and, when the server could not be reached or failed,
 * is tried again with what the field holds by then, until one lands; one the server refused
 * gives its reason and waits for the next edit. `state` tells a caller that wants to show it.
 */
export function useAutosaveField(initial: string, save: (value: string) => Promise<unknown>, delay = 600) {
  const [value, setValue] = useState(initial);
  const [state, setState] = useState<FieldSaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const failures = useRef(0);
  /** The latest `flush`, for a retry scheduled from inside it. */
  const again = useRef<() => void>(() => {});
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (pending.current === null) return;
    const next = pending.current;
    pending.current = null;
    setState("saving");
    saveRef.current(next).then(
      () => {
        failures.current = 0;
        setState("saved");
      },
      (err: unknown) => {
        // Newer typing waits to save on its own; otherwise these words are tried again.
        if (pending.current === null) pending.current = next;
        setState("failed");
        if (refused(err)) {
          // The server said no to these words: asking again will not change its mind. They
          // stay in the field, and the next edit (or leaving the field) tries again.
          toast.error(`A change did not save: ${(err as ApiError).message}`);
          return;
        }
        const wait = RETRY_MS[Math.min(failures.current, RETRY_MS.length - 1)];
        failures.current += 1;
        toast.error("A change did not save. It will be tried again.");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => again.current(), wait);
      },
    );
  }, []);

  useEffect(() => {
    again.current = flush;
  }, [flush]);
  useEffect(() => flush, [flush]);

  const change = useCallback(
    (next: string) => {
      setValue(next);
      pending.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [delay, flush],
  );

  return { value, change, flush, state };
}

export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}
