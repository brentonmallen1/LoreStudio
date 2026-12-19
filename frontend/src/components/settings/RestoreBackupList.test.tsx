import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "../../stores/toastStore";
import { server } from "../../test/mocks/server";
import type { RestorableBackup } from "../../types/system";
import RestoreBackupList from "./RestoreBackupList";

const nav = vi.hoisted(() => ({ reloadApp: vi.fn() }));
vi.mock("../../lib/navigation", () => nav);

const BACKUPS: RestorableBackup[] = [
  {
    filename: "before-restore-20261218-100000-000000.db",
    kind: "before-restore",
    created_at: "2026-12-18T10:00:00",
    size_bytes: 2097152,
  },
  {
    filename: "lorestudio-20261217-030000-000000.db",
    kind: "backup",
    created_at: "2026-12-17T03:00:00",
    size_bytes: 1048576,
  },
];

describe("restoring a backup", () => {
  beforeEach(() => {
    nav.reloadApp.mockClear();
    useToastStore.setState({ toasts: [] });
  });

  it("says what happens before anything does, then restores the one chosen and reloads", async () => {
    // Given the backups on disk
    let restored = "";
    server.use(
      http.post("/api/system/backups/restore", async ({ request }) => {
        restored = ((await request.json()) as { filename: string }).filename;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    render(<RestoreBackupList backups={BACKUPS} />);
    expect(screen.getByText("Before a restore")).toBeTruthy();

    // When the older one is chosen, the dialog explains first and nothing is sent
    fireEvent.click(screen.getAllByRole("button", { name: "Restore this backup…" })[1]);
    expect(screen.getByText(/for everyone who uses this LoreStudio/)).toBeTruthy();
    expect(screen.getByText(/saved as a backup marked “Before a restore”/)).toBeTruthy();
    expect(restored).toBe("");

    // Then confirming restores that backup and reloads the app
    fireEvent.click(screen.getByRole("button", { name: "Restore this backup" }));
    await waitFor(() => expect(nav.reloadApp).toHaveBeenCalled());
    expect(restored).toBe("lorestudio-20261217-030000-000000.db");
  });

  it("cancelling sends nothing", () => {
    render(<RestoreBackupList backups={BACKUPS} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Restore this backup…" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/for everyone who uses this LoreStudio/)).toBeNull();
    expect(nav.reloadApp).not.toHaveBeenCalled();
  });

  it("a refused backup says why and stays put", async () => {
    server.use(
      http.post("/api/system/backups/restore", () =>
        HttpResponse.json({ detail: "That backup is damaged." }, { status: 400 }),
      ),
    );
    render(<RestoreBackupList backups={BACKUPS} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Restore this backup…" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Restore this backup" }));

    await waitFor(() => expect(useToastStore.getState().toasts[0]?.text).toBe("That backup is damaged."));
    expect(useToastStore.getState().toasts[0].tone).toBe("error");
    expect(nav.reloadApp).not.toHaveBeenCalled();
  });

  it("with none on disk it says so", () => {
    render(<RestoreBackupList backups={[]} />);
    expect(screen.getByText("No backups on disk yet.")).toBeTruthy();
  });
});
