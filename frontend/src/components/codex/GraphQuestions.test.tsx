import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CodexNode, GraphAnswer, GraphQuestion } from "../../api/codex";
import GraphQuestions from "./GraphQuestions";

const QUESTIONS: GraphQuestion[] = [
  {
    id: "together",
    label: "Scenes two characters share",
    params: ["character", "character"],
    help: "",
  },
  { id: "set-in", label: "Scenes set in a place", params: ["location"], help: "Where it happens." },
];
const ask = vi.fn((_s: string, question: string, refs: string[]): Promise<GraphAnswer> =>
  Promise.resolve({
    question,
    title: "",
    summary: `Asked ${question} about ${refs.join(" and ")}`,
    rows: [{ kind: "scene", ref_id: "n1", label: "The Logbook", detail: "", context: "Chapter 1" }],
    synced: true,
  }),
);
vi.mock("../../api/codex", () => ({
  codexApi: {
    questions: () => Promise.resolve(QUESTIONS),
    ask: (s: string, q: string, r: string[]) => ask(s, q, r),
  },
}));

const node = (kind: string, ref_id: string, label: string): CodexNode => ({
  id: `node-${ref_id}`,
  kind,
  label,
  summary: "",
  ref_id,
  props: {},
});

function renderWith(nodes: CodexNode[]) {
  return render(
    <MemoryRouter>
      <GraphQuestions storyId="s1" nodes={nodes} />
    </MemoryRouter>,
  );
}

describe("Ask the graph", () => {
  beforeEach(() => {
    ask.mockClear();
  });

  it("asks the first question it can answer, with two different characters", async () => {
    // Given two characters and a place
    renderWith([
      node("character", "c2", "Eleanor"),
      node("character", "c1", "Calder"),
      node("location", "p1", "Lighthouse"),
    ]);
    // When it loads / Then it asks about both characters, in label order, and links the scene
    await screen.findByText("Asked together about c1 and c2");
    expect(screen.getByRole("link", { name: "The Logbook" }).getAttribute("href")).toBe(
      "/stories/s1/write/n1",
    );
    expect(screen.getByText("Chapter 1")).toBeTruthy();
  });

  it("skips a question the story has too few things for", async () => {
    // Given one character only / When it loads / Then the place question is asked instead
    renderWith([node("character", "c1", "Calder"), node("location", "p1", "Lighthouse")]);
    await screen.findByText("Asked set-in about p1");
    const together = screen.getByRole("option", { name: QUESTIONS[0].label }) as HTMLOptionElement;
    expect(together.disabled).toBe(true);
  });

  it("asks again when a blank changes", async () => {
    // Given three characters, asked about the first two
    renderWith([node("character", "a", "Ann"), node("character", "b", "Ben"), node("character", "c", "Cal")]);
    await screen.findByText("Asked together about a and b");
    // When the second blank becomes Cal / Then the answer is about Ann and Cal
    fireEvent.change(screen.getByLabelText("Character 2"), { target: { value: "c" } });
    await screen.findByText("Asked together about a and c");
    await waitFor(() => expect(ask).toHaveBeenLastCalledWith("s1", "together", ["a", "c"]));
  });
});
