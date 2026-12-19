import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { codexApi, type CodexNode, type GraphAnswer, type GraphQuestion } from "../../api/codex";
import { nodeLabel } from "../../lib/graph/codexVocabulary";
import { defaultRefs, thingPath } from "../../lib/graph/questions";
import Term from "../common/Term";
import styles from "./GraphQuestions.module.css";

interface Props {
  storyId: string;
  /** The graph's things, so each blank offers what the story has. */
  nodes: CodexNode[];
}

/**
 * Ask the graph (Connections): a few fixed questions, answered from the links the graph
 * holds and nothing else. No model is involved, so Writer mode has it too, and the same
 * question gives the same answer until the story changes.
 */
export default function GraphQuestions({ storyId, nodes }: Props) {
  const [questions, setQuestions] = useState<GraphQuestion[]>([]);
  // What the author picked; until then, the first question the story can answer.
  const [chosen, setChosen] = useState<{ id: string; refs: string[] } | null>(null);
  const [answer, setAnswer] = useState<GraphAnswer | null>(null);

  const byKind = useMemo(() => {
    const out: Record<string, CodexNode[]> = {};
    for (const n of [...nodes].sort((a, b) => a.label.localeCompare(b.label))) (out[n.kind] ??= []).push(n);
    return out;
  }, [nodes]);

  useEffect(() => {
    codexApi
      .questions()
      .then(setQuestions)
      .catch(() => setQuestions([]));
  }, []);

  // A question is usable when the story has enough things for every blank, all different.
  const usable = useCallback(
    (q: GraphQuestion) =>
      q.params.every(
        (kind, i) => (byKind[kind]?.length ?? 0) > q.params.slice(0, i).filter((k) => k === kind).length,
      ),
    [byKind],
  );
  const fallback = useMemo(() => questions.find(usable), [questions, usable]);
  const questionId = chosen?.id ?? fallback?.id ?? "";
  const question = questions.find((q) => q.id === questionId);
  const refs = useMemo(
    () => chosen?.refs ?? (fallback ? defaultRefs(fallback.params, byKind) : []),
    [chosen, fallback, byKind],
  );

  const ready = !!question && refs.length === question.params.length && refs.every(Boolean);
  // The graph's things are a dependency too: a rebuild may change the answer.
  useEffect(() => {
    if (!ready) return;
    let live = true;
    codexApi
      .ask(storyId, questionId, refs)
      .then((a) => live && setAnswer(a))
      .catch(() => live && setAnswer(null));
    return () => {
      live = false;
    };
  }, [storyId, ready, questionId, refs, nodes]);

  if (!questions.length) return null;

  function choose(id: string) {
    const next = questions.find((q) => q.id === id);
    setChosen({ id, refs: next ? defaultRefs(next.params, byKind) : [] });
    setAnswer(null);
  }

  return (
    <section className={styles.box} aria-label="Ask the graph">
      <h2 className={styles.title}>Ask the graph</h2>
      <p className={styles.about}>
        Exact answers from the graph&apos;s links: who is where, and where a <Term id="thread">thread</Term>{" "}
        goes quiet. Nothing is guessed, so the same question gives the same answer until the story changes.
      </p>
      <div className={styles.controls}>
        <select
          className={styles.select}
          value={questionId}
          onChange={(e) => choose(e.target.value)}
          aria-label="Question"
        >
          {questions.map((q) => (
            <option key={q.id} value={q.id} disabled={!usable(q)}>
              {q.label}
            </option>
          ))}
        </select>
        {question?.params.map((kind, i) => (
          <select
            key={`${question.id}-${i}`}
            className={styles.select}
            value={refs[i] ?? ""}
            onChange={(e) =>
              setChosen({ id: questionId, refs: refs.map((r, j) => (j === i ? e.target.value : r)) })
            }
            aria-label={`${nodeLabel(kind)} ${i + 1}`}
          >
            {(byKind[kind] ?? []).map((n) => (
              <option key={n.ref_id} value={n.ref_id}>
                {n.label}
              </option>
            ))}
          </select>
        ))}
      </div>
      {question && <p className={styles.help}>{question.help}</p>}
      {answer && (
        <div className={styles.answer} aria-live="polite">
          <p className={styles.summary}>{answer.summary}</p>
          {answer.rows.length > 0 && (
            <ol className={styles.rows}>
              {answer.rows.map((row) => (
                <li key={`${row.kind}-${row.ref_id}`} className={styles.row}>
                  <Link className={styles.rowLink} to={thingPath(storyId, row)}>
                    {row.label}
                  </Link>
                  {row.context && <span className={styles.context}>{row.context}</span>}
                  {row.detail && <span className={styles.detail}>{row.detail}</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
