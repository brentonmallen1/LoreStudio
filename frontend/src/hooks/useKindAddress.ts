import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

/**
 * Keeps a kind filter's address in step with what it shows (Lorebook › World, the Compendium).
 * A kind shown because it was remembered is written into the address, so a panel tab on it is
 * named for it. An entry opened from All goes back to All when it closes to its own kind,
 * since the writer came from there, not from that kind's list.
 */
export function useKindAddress(kind: string | null, entryId: string | undefined, allPath: string): void {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const shown = useRef<{ kind: string | null; entryId?: string } | null>(null);
  const fromAll = useRef(false);

  useEffect(() => {
    const before = shown.current;
    shown.current = { kind, entryId };
    if (entryId) {
      // Opened from a list: remember whether that list was All. Entry to entry keeps it.
      if (before && !before.entryId) fromAll.current = before.kind === null;
      return;
    }
    const closed = Boolean(before?.entryId);
    if (closed && fromAll.current && kind === before?.kind) {
      fromAll.current = false;
      navigate(allPath, { replace: true });
      return;
    }
    if (closed) fromAll.current = false;
    if (kind && params.get("kind") !== kind)
      setParams(
        (p) => {
          p.set("kind", kind);
          return p;
        },
        { replace: true },
      );
  }, [kind, entryId, allPath, navigate, params, setParams]);
}
