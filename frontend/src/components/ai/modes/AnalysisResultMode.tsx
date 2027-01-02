import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Orbit } from "lucide-react";
import { useAIStore, type AISession } from "../../../stores/aiStore";
import { useAIModeState } from "../../../hooks/useAIModeState";
import { aiFeatureLabel } from "../../../lib/ai/features.generated";
import AIModeWrapper from "../AIModeWrapper";
import AnalysisResult from "../../chronicle/analysis/AnalysisResult";
import JsonValue from "../JsonValue";
import MessageList from "../shared/MessageList";
import MentionComposer from "../shared/MentionComposer";
import styles from "./AnalysisResultMode.module.css";

/**
 * The report the conversation is about, folded to one line: the page that opened it often
 * shows the same report beside the panel, and this copy is for after the author moves on.
 * The panel's header names the analysis, so the line does not repeat it.
 */
function FoldedReport({ result }: { result: NonNullable<AISession["result"]> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
        {open ? "Hide report" : "Show report"}
      </button>
      {open && (
        <section className={styles.result} aria-label="Result">
          <AnalysisResult
            feature={result.feature}
            result={result.data}
            fallback={<JsonValue value={result.data} />}
          />
        </section>
      )}
    </>
  );
}

/**
 * An analysis, shown as a session (doc 06 §2.1).
 *
 * Page-level analyses used to render into a modal and disappear with it. Opening them
 * here gives every AI output one place to be found, with the conversation underneath for
 * "why did you flag that?" — and Chronicle keeps the permanent record either way.
 */
export default function AnalysisResultMode({ session }: { session: AISession }) {
  const { sendMessage, cancelStreaming, regenerate } = useAIStore();
  const state = useAIModeState(session);
  const result = session.result;
  const { storyId } = session.context;
  const { recordInteraction } = state.transparency;

  // The report is known before the first question, so what would be sent can be read before it too.
  useEffect(() => recordInteraction(), [recordInteraction]);

  /** What was sent for this conversation, or what would be: the request the chat itself makes. */
  function showWhatWasSent() {
    void state.transparency.open(
      {
        context_type: "scene-chat",
        story_id: storyId,
        node_id: "__story__",
        user_message: [...session.messages].reverse().find((m) => m.role === "user")?.content,
        report: result,
      },
      state.lastResponse.current,
      // By conversation: the story's latest call may be another chat's, with no report in it.
      session.chronicleSessionId
        ? { feature: "scene-chat", story_id: storyId, session_id: session.chronicleSessionId }
        : undefined,
    );
  }

  function handleSend(text?: string) {
    const content = (text ?? state.input).trim();
    if (!content || session.isStreaming) return;
    sendMessage(session.id, content, undefined, state.sessionParams);
    state.setInput("");
  }

  return (
    <AIModeWrapper
      session={session}
      state={state}
      icon={Orbit}
      title={result ? aiFeatureLabel(result.feature) : "Analysis"}
      onTransparencyClick={showWhatWasSent}
    >
      {result && <FoldedReport key={session.id} result={result} />}

      <MessageList
        messages={session.messages}
        streamingText={session.streamingText}
        streamingThinking={session.streamingThinking}
        isStreaming={session.isStreaming}
        onRegenerate={() => regenerate(session.id)}
        onSaveNote={state.saveToNotes}
        onShowCall={showWhatWasSent}
        emptyText="Ask about this analysis: why something was flagged, what to do about it, what it missed."
      />

      <MentionComposer
        sessionId={session.id}
        value={state.input}
        onChange={state.setInput}
        onSend={() => handleSend()}
        onCancel={() => cancelStreaming(session.id)}
        disabled={session.isStreaming}
        placeholder="Ask about this analysis…"
      />
    </AIModeWrapper>
  );
}
