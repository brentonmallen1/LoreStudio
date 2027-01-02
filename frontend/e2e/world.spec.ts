import { expect, test } from "@playwright/test";
import { newStory, signInAsNewWriter } from "./story";

test("a first system added to an empty World is listed under its name", async ({ page }) => {
  // Given a story with nothing in its World
  const token = await signInAsNewWriter(page);
  const story = await newStory(token, []);
  const world = `/stories/${story.id}/lorebook/world`;
  await page.goto(world);
  const systems = page.getByRole("listbox", { name: "Systems" });
  await expect(systems).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(0);

  // When the writer adds a system and types its name. Every kind's button is called "Add";
  // Systems is the first kind on the page.
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("The tide tax");
  await name.press("Enter");

  // Then it is the one system listed, under that name, and still is when World is opened again
  await expect(systems.getByRole("option")).toHaveText(["The tide tax"]);
  await page.goto(world);
  await expect(systems.getByRole("option")).toHaveText(["The tide tax"]);
});
