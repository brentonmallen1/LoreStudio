import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { useAIAvailable } from "../../lib/mode";
import { aiCallsApi } from "../../api/aiCalls";
import styles from "../../pages/Settings.module.css";

/**
 * "What leaves this machine." Every outbound connection the app can make, listed plainly.
 * The statement about telemetry must stay true: if a telemetry endpoint is ever added, it goes here first.
 */
export default function PrivacySection() {
  const aiAvailable = useAIAvailable();
  // Where AI calls go: Ollama, or an OpenAI-compatible server (perhaps a hosted one).
  const [server, setServer] = useState<{ name: string; url: string } | null>(null);
  const [purged, setPurged] = useState<number | null>(null);
  const [purging, setPurging] = useState(false);

  async function purge() {
    if (
      !window.confirm(
        "Delete every stored AI prompt and response? The record that each call happened is kept.",
      )
    ) {
      return;
    }
    setPurging(true);
    try {
      setPurged((await aiCallsApi.purgePayloads()).removed);
    } finally {
      setPurging(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    api
      .getLLMSettings()
      .then((s) => {
        if (cancelled) return;
        setServer(
          s.provider === "openai"
            ? { name: "OpenAI-compatible server", url: s.effective_openai_url }
            : { name: "Ollama", url: s.effective_ollama_url },
        );
      })
      .catch(() => {
        if (!cancelled) setServer(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={styles.card}>
      <p className={styles.sectionHint}>
        LoreStudio runs on your machine. Your manuscript, notes and characters stay in its database. These are
        the only places data can be sent, and each is something you configured:
      </p>
      <ul className={styles.plainList}>
        <li>
          <strong>{server?.name ?? "The model server"}</strong>:{" "}
          {aiAvailable ? (server?.url ?? "not configured") : "not contacted (AI is off)"}.
          {aiAvailable && (
            <>
              {" "}
              Receives the text each AI feature shows in its “What the AI sees” view. Nothing is sent unless
              you trigger an AI feature.
            </>
          )}
        </li>
        <li>
          <strong>GitHub</strong>: asked for the latest release only when you press Check now under{" "}
          <a href="#about">About and updates</a>, or once a day if you switch that on under{" "}
          <a href="#automatic">Automatic work</a> (off by default). Nothing about you or your stories is sent.
        </li>
        <li>
          <strong>Telemetry and analytics</strong>: none. The app makes no other network requests.
        </li>
      </ul>
      <p className={styles.sectionHint}>
        Every AI call is recorded in Chronicle › Activity: the prompt, the messages, the options sent and the
        raw response, including calls that failed or that you stopped. Every data change is recorded in
        Chronicle › Changes.
      </p>
      <p className={styles.sectionHint}>
        Prompts and responses are kept for the number of days set under{" "}
        <a href="#automatic">Automatic work</a> (90 by default), then deleted. The summary of each call
        (feature, model, tokens, status) is kept, so the history of what ran stays complete either way.
      </p>
      <button className={styles.dangerBtn} onClick={purge} disabled={purging}>
        {purging ? "Deleting…" : "Delete stored prompts and responses now"}
      </button>
      {purged !== null && (
        <p className={styles.sectionHint}>
          Deleted the prompts and responses of {purged} {purged === 1 ? "call" : "calls"}.
        </p>
      )}
    </div>
  );
}
