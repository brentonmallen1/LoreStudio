import { Feather } from "lucide-react";
import { useAIStore } from "../../../stores/aiStore";
import type { AISession } from "../../../stores/aiStore";
import { useAIModeState } from "../../../hooks/useAIModeState";
import AIModeWrapper from "../AIModeWrapper";
import MessageList from "../shared/MessageList";
import MentionComposer from "../shared/MentionComposer";
import styles from "./AssistantMode.module.css";

/** The author writes the letter; these ask about it rather than for one. */
const STARTERS = ["What do agents expect in a query letter?", "What should a query leave out?"];

interface Props {
  session: AISession;
}

export default function QueryLetterMode({ session }: Props) {
  const state = useAIModeState(session);
  const { sendMessage, cancelStreaming } = useAIStore();
  const storyId = session.context.storyId ?? "";

  function handleSend(text?: string) {
    const content = (text ?? state.input).trim();
    if (!content || session.isStreaming) return;
    state.lastUserMsg.current = content;
    sendMessage(session.id, content, undefined, state.sessionParams);
    state.setInput("");
  }

  return (
    <AIModeWrapper session={session} state={state} icon={Feather} title="Read My Query Letter">
      {session.messages.length === 0 && !session.isStreaming ? (
        <div className={styles.empty}>
          <Feather size={22} className={styles.emptyIcon} />
          <p className={styles.emptyTitle}>Your query letter</p>
          <p className={styles.emptyHint}>
            {storyId
              ? "Paste the query letter you wrote. It is checked against what agents expect (hook, protagonist and stakes, genre and word count, comparable titles, bio, length) and against your story. It is never rewritten for you."
              : "Add a story to context to have your query letter read."}
          </p>
          {storyId && (
            <div className={styles.starters}>
              {STARTERS.map((p) => (
                <button
                  key={p}
                  className={styles.starterBtn}
                  onClick={() => handleSend(p)}
                  disabled={session.isStreaming}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <MessageList
          messages={session.messages}
          streamingText={session.streamingText}
          streamingThinking={session.streamingThinking}
          isStreaming={session.isStreaming}
          emptyText="Paste your letter to have it read."
        />
      )}

      <MentionComposer
        sessionId={session.id}
        value={state.input}
        onChange={state.setInput}
        onSend={() => handleSend()}
        onCancel={() => cancelStreaming(session.id)}
        disabled={session.isStreaming || !storyId}
        placeholder={
          session.messages.length > 0
            ? "Paste your next draft, or ask about a point…"
            : "Paste your query letter…"
        }
      />
    </AIModeWrapper>
  );
}
