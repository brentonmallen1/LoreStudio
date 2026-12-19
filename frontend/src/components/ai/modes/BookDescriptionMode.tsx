import { Feather } from "lucide-react";
import { useAIStore } from "../../../stores/aiStore";
import type { AISession } from "../../../stores/aiStore";
import { useAIModeState } from "../../../hooks/useAIModeState";
import AIModeWrapper from "../AIModeWrapper";
import MessageList from "../shared/MessageList";
import MentionComposer from "../shared/MentionComposer";
import { useStoryFormat } from "../../../lib/storyFormat";
import styles from "./AssistantMode.module.css";

/** The author writes the description; these ask about it rather than for one. */
const STARTERS = [
  "What does a book description in my genre need to do?",
  "What questions should my description answer for a reader?",
];

/** A script sells on a logline and a synopsis rather than jacket copy (doc 25, P7). */
const SCRIPT_STARTERS = [
  "What does a logline need to name?",
  "What does a reader at a company expect from a synopsis?",
];

interface Props {
  session: AISession;
}

export default function BookDescriptionMode({ session }: Props) {
  const state = useAIModeState(session);
  const { sendMessage, cancelStreaming } = useAIStore();
  const storyId = session.context.storyId ?? "";
  const script = useStoryFormat() !== "prose";
  const starters = script ? SCRIPT_STARTERS : STARTERS;

  function handleSend(text?: string) {
    const content = (text ?? state.input).trim();
    if (!content || session.isStreaming) return;
    state.lastUserMsg.current = content;
    sendMessage(session.id, content, undefined, state.sessionParams);
    state.setInput("");
  }

  return (
    <AIModeWrapper
      session={session}
      state={state}
      icon={Feather}
      title={script ? "Read My Logline & Synopsis" : "Read My Book Description"}
    >
      {session.messages.length === 0 && !session.isStreaming ? (
        <div className={styles.empty}>
          <Feather size={22} className={styles.emptyIcon} />
          <p className={styles.emptyTitle}>
            {script ? "Your logline and synopsis" : "Your book description"}
          </p>
          <p className={styles.emptyHint}>
            {!storyId
              ? "Add a story to context to have your description read."
              : script
                ? "Paste the logline or synopsis you wrote. It is read against your script and what a reader at a company expects, and you get what works, what is missing and questions to answer. It is never rewritten for you."
                : "Paste the back-cover copy you wrote. It is read against what your story says it is and what your genre expects, and you get what works, what is missing and questions to answer. It is never rewritten for you."}
          </p>
          {storyId && (
            <div className={styles.starters}>
              {starters.map((p) => (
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
          emptyText="Paste your description to have it read."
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
            : "Paste your description…"
        }
      />
    </AIModeWrapper>
  );
}
