import type { ComponentType } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { kindHost, sectionPath } from "../../../lib/routes";
import { loadKind, saveKind, shownKind } from "../../../lib/kindFilter";
import { useKindAddress } from "../../../hooks/useKindAddress";
import type { PageProps } from "../../../pages/routeElements";
import KindFilter from "../../common/KindFilter";
import HistorySection from "./HistorySection";
import {
  CalendarsSection,
  CulturesSection,
  SystemsSection,
  TravelSection,
  type WorldKindProps,
} from "./WorldSections";
import styles from "../Lorebook.module.css";

/** Each kind's own body, unchanged from when it was a section: its list, its sheet, its Add. */
const BODIES: Record<string, ComponentType<WorldKindProps>> = {
  systems: SystemsSection,
  cultures: CulturesSection,
  history: HistorySection,
  calendars: CalendarsSection,
  travel: TravelSection,
};

const KINDS = kindHost("lorebook", "systems")?.kinds ?? [];
const KIND_IDS = KINDS.map((k) => k.id);

/**
 * Lorebook › World (places audit, idea 2): systems, cultures, history, calendars and travel,
 * five sections once, behind one filter. All lists every kind under its own heading, each with
 * its Add; a kind shows its own list and sheet. The kind is in the address (`?kind=`, which old
 * addresses and the palette use) and the last one chosen is remembered for the story.
 */
export default function WorldSection({ storyId }: PageProps) {
  const { entryId } = useParams<{ entryId?: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const kind = shownKind(params.get("kind"), entryId, loadKind("world", storyId), KIND_IDS);
  useKindAddress(kind, entryId, sectionPath(storyId, "lorebook", "world"));
  const Body = kind ? BODIES[kind] : null;

  function choose(next: string | null) {
    if (next === kind) return;
    saveKind("world", storyId, next);
    navigate(sectionPath(storyId, "lorebook", next ?? "world"));
  }

  return (
    <div className={styles.world}>
      <div className={styles.worldBar}>
        <KindFilter kinds={KINDS} value={kind} onChange={choose} label="Show in World" />
      </div>
      {Body ? (
        <Body key={kind} />
      ) : (
        <div className={styles.worldAll}>
          {KINDS.map((k) => {
            const Group = BODIES[k.id];
            return <Group key={k.id} asGroup />;
          })}
        </div>
      )}
    </div>
  );
}
