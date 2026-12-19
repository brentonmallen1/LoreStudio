import { Link } from "react-router-dom";
import { File, FileText, Image as ImageIcon, Link as LinkIcon, Network } from "lucide-react";
import { api } from "../../api/client";
import { KIND_LABELS, matches, rowKind, rowPath, type IndexKind, type IndexRow } from "../../lib/compendium";
import type { RouteKind } from "../../lib/routes";
import { ago } from "../../lib/serverDate";
import { elementForRow, useSeriesStore } from "../../stores/seriesStore";
import styles from "./CompendiumIndex.module.css";

const ICONS: Record<IndexKind, typeof File> = {
  note: FileText,
  url: LinkIcon,
  document: File,
  image: ImageIcon,
  diagram: Network,
};

/**
 * Everything in the Compendium with no kind chosen (doc 13 P5, places audit idea 3): research,
 * images and diagrams, each under its own heading, newest first, one search across them. A row
 * opens where it is kept.
 */
export default function CompendiumAll({
  storyId,
  rows,
  kinds,
  query,
}: {
  storyId: string;
  rows: IndexRow[];
  kinds: RouteKind[];
  query: string;
}) {
  const series = useSeriesStore((s) => s.series);
  const shown = rows.filter((r) => matches(r, query));
  if (rows.length > 0 && shown.length === 0) return <p className={styles.empty}>Nothing matches.</p>;
  return (
    <>
      {kinds.map((k) => {
        const mine = shown.filter((r) => rowKind(r.kind) === k.id);
        if (mine.length === 0) return null;
        return (
          <section key={k.id} className={styles.group} aria-labelledby={`compendium-${k.id}`}>
            <h2 id={`compendium-${k.id}`} className={styles.groupHead}>
              {k.label} <span>{mine.length}</span>
            </h2>
            <ul className={styles.list}>
              {mine.map((r) => {
                const Icon = ICONS[r.kind];
                return (
                  <li key={`${r.kind}:${r.id}`}>
                    <Link to={rowPath(storyId, r)} className={styles.row}>
                      {r.kind === "image" ? (
                        <img className={styles.thumb} src={api.assetFileUrl(r.id)} alt="" loading="lazy" />
                      ) : (
                        <span className={styles.icon} aria-hidden>
                          <Icon size={15} />
                        </span>
                      )}
                      <span className={styles.body}>
                        <span className={styles.title}>{r.title}</span>
                        {r.preview && <span className={styles.preview}>{r.preview}</span>}
                      </span>
                      <span className={styles.meta}>
                        <span>
                          {KIND_LABELS[r.kind].replace(/s$/, "")}
                          {elementForRow(series, storyId, r.id) && " · shared with the series"}
                          {r.tags.length > 0 && ` · ${r.tags.slice(0, 3).join(", ")}`}
                        </span>
                        <span className={styles.when}>{ago(r.updated_at)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
