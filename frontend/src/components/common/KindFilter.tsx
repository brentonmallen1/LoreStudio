import type { LucideIcon } from "lucide-react";
import styles from "./KindFilter.module.css";

export interface KindOption {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** How many there are, when known. */
  count?: number;
  /** What the kind is, as the chip's tooltip. */
  purpose?: string;
}

/**
 * One row of chips that narrows a section to one kind, All first. The pressed chip is the
 * kind shown; picking it again changes nothing (All is its own chip).
 */
export default function KindFilter({
  kinds,
  value,
  onChange,
  allLabel = "All",
  allCount,
  label = "Show",
}: {
  kinds: KindOption[];
  /** The kind shown, null for All. */
  value: string | null;
  onChange: (kind: string | null) => void;
  allLabel?: string;
  allCount?: number;
  label?: string;
}) {
  return (
    <div className={styles.chips} role="group" aria-label={label}>
      <button
        type="button"
        className={styles.chip}
        aria-pressed={value === null}
        onClick={() => onChange(null)}
      >
        {allLabel}
        {allCount !== undefined && <span>{allCount}</span>}
      </button>
      {kinds.map(({ id, label: name, icon: Icon, count, purpose }) => (
        <button
          key={id}
          type="button"
          className={styles.chip}
          aria-pressed={value === id}
          title={purpose}
          onClick={() => onChange(id)}
        >
          {Icon && <Icon size={13} aria-hidden />}
          {name}
          {count !== undefined && <span>{count}</span>}
        </button>
      ))}
    </div>
  );
}
