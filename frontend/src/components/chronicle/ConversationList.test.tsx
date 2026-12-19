import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChronicleSession } from "../../types";
import ConversationList from "./ConversationList";
import type { Conversations } from "./useConversations";

const row = (id: string, title = "") =>
  ({
    id,
    story_id: "s1",
    context_type: "scene",
    context_id: "n1",
    context_label: "The Lamp Room",
    title,
    archived: false,
    updated_at: "2026-12-19T10:00:00Z",
    message_count: 3,
    last_message_preview: "Why the lamp?",
  }) as ChronicleSession;

function actions(): Conversations {
  return {
    sessions: null,
    total: 0,
    working: false,
    titling: null,
    archive: vi.fn(),
    remove: vi.fn(),
    rename: vi.fn(),
    fork: vi.fn(),
    generateTitle: vi.fn(),
    resume: vi.fn().mockResolvedValue(undefined),
  };
}

describe("the one conversation list", () => {
  it("opens a chosen row in the Assistant", async () => {
    // Given the Assistant's short list
    const c = actions();
    const onResumed = vi.fn();
    render(<ConversationList compact sessions={[row("a")]} conversations={c} onResumed={onResumed} />);
    // When a row is chosen
    fireEvent.click(screen.getByText("Scene: The Lamp Room"));
    // Then it opens in the Assistant and the menu is told
    expect(c.resume).toHaveBeenCalledWith(row("a"));
    await vi.waitFor(() => expect(onResumed).toHaveBeenCalled());
    expect(screen.getByText(/3 messages ·/)).toBeTruthy();
  });

  it("renames a row in place", () => {
    const c = actions();
    render(<ConversationList sessions={[row("a")]} conversations={c} />);
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const input = screen.getByRole("textbox", { name: "Name this conversation" });
    fireEvent.change(input, { target: { value: "The lamp fails" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(c.rename).toHaveBeenCalledWith("a", "The lamp fails");
    expect(c.resume).not.toHaveBeenCalled();
  });

  it("offers a generated name only while a row has none", () => {
    const c = actions();
    render(<ConversationList sessions={[row("a"), row("b", "Named")]} conversations={c} />);
    const name = screen.getAllByRole("button", { name: "Name it with the Assistant" });
    expect(name).toHaveLength(1);
    fireEvent.click(name[0]);
    expect(c.generateTitle).toHaveBeenCalledWith(row("a"));
  });

  it("picks rows instead of opening them while some are picked, and reads one here", () => {
    const c = actions();
    const onToggle = vi.fn();
    const onRead = vi.fn();
    render(
      <ConversationList
        sessions={[row("a")]}
        conversations={c}
        picked={new Set(["x"])}
        onToggle={onToggle}
        onRead={onRead}
      />,
    );
    fireEvent.click(screen.getByText("Scene: The Lamp Room"));
    expect(onToggle).toHaveBeenCalledWith("a");
    expect(c.resume).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Read it here" }));
    expect(onRead).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: /^Fork/ }));
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(c.fork).toHaveBeenCalledWith(row("a"));
    expect(c.archive).toHaveBeenCalledWith(["a"]);
    expect(c.remove).toHaveBeenCalledWith(["a"]);
  });
});
