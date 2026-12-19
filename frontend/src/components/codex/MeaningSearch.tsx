import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Orbit } from "lucide-react";
import { codexApi, type MeaningSearch as SearchOut } from "../../api/codex";
import { thingPath } from "../../lib/graph/questions";
import AIOnly from "../ai/AIOnly";
import Term from "../common/Term";
import styles from "./MeaningSearch.module.css";

/**
 * Search by meaning (Connections, Studio only): the words are turned into a vector by the
 * embedding model and matched against every indexed passage, so "the night the lamp failed"
 * finds the scene that never uses those words. Each result says where its passage is from.
 * When the model is not answering, it says so in one line and the rest of the page works.
 */
export default function MeaningSearch({ storyId }: { storyId: string }) {
  return (
    <AIOnly>
      <Search storyId={storyId} />
    </AIOnly>
  );
}

function Search({ storyId }: { storyId: string }) {
  const [query, setQuery] = useState("");
  const [out, setOut] = useState<SearchOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [indexing, setIndexing] = useState(false);

  async function run(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    try {
      setOut(await codexApi.search(storyId, query.trim()));
    } catch {
      setOut({ results: [], indexed: 0, available: false, model: "" });
    } finally {
      setBusy(false);
    }
  }

  async function index() {
    await codexApi.reindex(storyId);
    setIndexing(true);
  }

  return (
    <section className={styles.box} aria-label="Search by meaning">
      <h2 className={styles.title}>Search by meaning</h2>
      <p className={styles.about}>
        Describe what you are looking for in your own words. The <Term id="codex">Codex</Term> finds the
        passages closest in meaning, even when they use other words.
      </p>
      <form className={styles.form} onSubmit={run}>
        <input
          className={styles.input}
          type="search"
          value={query}
          maxLength={500}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="the night the lamp failed"
          aria-label="What to search for"
        />
        <button className={styles.searchBtn} data-ai="" type="submit" disabled={busy || !query.trim()}>
          <Orbit size={13} aria-hidden />
          {busy ? "Searching…" : "Search"}
        </button>
      </form>
      {out && <Results storyId={storyId} out={out} indexing={indexing} onIndex={() => void index()} />}
    </section>
  );
}

function Results({
  storyId,
  out,
  indexing,
  onIndex,
}: {
  storyId: string;
  out: SearchOut;
  indexing: boolean;
  onIndex: () => void;
}) {
  if (!out.available)
    return (
      <p className={styles.quiet}>The embedding model is not answering, so this search is resting for now.</p>
    );
  if (!out.indexed)
    return (
      <p className={styles.quiet}>
        {indexing
          ? "Indexing has started. Search again when it finishes."
          : `Nothing is indexed${out.model ? ` with ${out.model}` : ""} yet.`}{" "}
        {!indexing && (
          <button className={styles.searchBtn} data-ai="" type="button" onClick={onIndex}>
            <Orbit size={13} aria-hidden />
            Index the story
          </button>
        )}
      </p>
    );
  if (!out.results.length) return <p className={styles.quiet}>Nothing close in meaning.</p>;
  return (
    <ol className={styles.results} aria-live="polite">
      {out.results.map((r, i) => (
        <li key={`${r.kind}-${r.ref_id}-${i}`} className={styles.result}>
          <Link className={styles.label} to={thingPath(storyId, r)}>
            {r.label}
          </Link>
          <span className={styles.why}>{r.why}</span>
          <p className={styles.passage}>{r.text}</p>
        </li>
      ))}
    </ol>
  );
}
