import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { server } from "../../test/mocks/server";
import { useAuthStore } from "../../stores/authStore";
import PasswordCard from "./PasswordCard";

afterEach(() => localStorage.clear());

function fill(current: string, next: string, again: string) {
  fireEvent.change(screen.getByLabelText("Current password"), { target: { value: current } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: next } });
  fireEvent.change(screen.getByLabelText("New password again"), { target: { value: again } });
}

describe("changing the password", () => {
  it("keeps this window signed in with the new token", async () => {
    let sent: unknown = null;
    server.use(
      http.post("/api/auth/password", async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ access_token: "new-token" });
      }),
    );
    render(<PasswordCard />);

    fill("old-password", "a-new-password", "a-new-password");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    await waitFor(() => expect(localStorage.getItem("ls_token")).toBe("new-token"));
    expect(useAuthStore.getState().token).toBe("new-token");
    expect(sent).toEqual({ current_password: "old-password", new_password: "a-new-password" });
  });

  it("waits for a long enough password typed the same twice", () => {
    render(<PasswordCard />);
    const button = screen.getByRole("button", { name: "Change password" });

    fill("old-password", "short", "short");
    expect(button).toHaveProperty("disabled", true);
    expect(screen.getByText("At least 8 characters.")).toBeTruthy();

    fill("old-password", "a-new-password", "a-different-one");
    expect(button).toHaveProperty("disabled", true);
    expect(screen.getByText("The two new passwords are not the same.")).toBeTruthy();
  });
});
