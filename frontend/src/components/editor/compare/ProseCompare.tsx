import { useMemo } from "react";
import { diffTakes, paragraphsOf, type Side } from "../../../lib/takes/diff";
import takeStyles from "../takes/Takes.module.css";

/**
 * Two versions of a scene's prose side by side, the words only one of them has marked: struck
 * through on soft red in the first, soft green in the second, as in Compare takes. Used by the
 * scene's history and by a save conflict.
 */
export default function ProseCompare({
  a,
  b,
  aTitle,
  bTitle,
  aOnly,
  bOnly,
}: {
  a: string;
  b: string;
  aTitle: string;
  bTitle: string;
  /** The legend's words for each side's marks ("only in this version"). */
  aOnly: string;
  bOnly: string;
}) {
  const diff = useMemo(() => diffTakes(paragraphsOf(a), paragraphsOf(b)), [a, b]);
  return (
    <>
      <p role="status" className={takeStyles.hint}>
        {diff.changes === 0
          ? "The same words in both"
          : `${diff.changes} ${diff.changes === 1 ? "place differs" : "places differ"}`}
      </p>
      <div className={takeStyles.columns}>
        <Column title={aTitle} side={diff.a} which="a" />
        <Column title={bTitle} side={diff.b} which="b" />
      </div>
      <div className={takeStyles.legend}>
        <span className={takeStyles.key}>
          <span className={takeStyles.swatch} data-only="a" aria-hidden />
          {aOnly}
        </span>
        <span className={takeStyles.key}>
          <span className={takeStyles.swatch} data-only="b" aria-hidden />
          {bOnly}
        </span>
        <span>Unmarked text is the same in both.</span>
      </div>
    </>
  );
}

function Column({ title, side, which }: { title: string; side: Side; which: "a" | "b" }) {
  return (
    <section className={takeStyles.column} aria-label={title}>
      <div className={takeStyles.columnHead}>
        <span className={takeStyles.columnName}>{title}</span>
      </div>
      <div className={takeStyles.prose}>
        {side.length === 0 || (side.length === 1 && side[0].length === 0) ? (
          <p className={takeStyles.empty}>No words.</p>
        ) : (
          side.map((runs, i) => (
            <p key={i}>
              {runs.map((r, j) =>
                !r.only ? (
                  r.text
                ) : which === "a" ? (
                  <del key={j} className={takeStyles.only} data-only="a">
                    {r.text}
                  </del>
                ) : (
                  <ins key={j} className={takeStyles.only} data-only="b">
                    {r.text}
                  </ins>
                ),
              )}
            </p>
          ))
        )}
      </div>
    </section>
  );
}
