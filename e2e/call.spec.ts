import { expect, test } from "@playwright/test";
import { callLink, enter, expectVideo, goHome, speaker } from "./people";

test.afterEach(goHome);

test("two people see, hear and read each other", async () => {
  const [ana, john] = await Promise.all([speaker("es.wav"), speaker("en.wav")]);

  await ana.goto("/");
  await enter(ana, "es");
  const link = await callLink(ana);

  await john.goto(link);
  await expect(john.getByRole("heading", { name: "Someone is waiting" })).toBeVisible();
  await enter(john, "en");

  await Promise.all([expectVideo(ana), expectVideo(john)]);
  await expect(ana.locator("#waiting")).toBeHidden();

  await ana.getByRole("button", { name: "Transcript" }).click();
  await expect(ana.locator("#transcript-lines")).toContainText(/what time should I be there/i);
  await john.getByRole("button", { name: "Transcript" }).click();
  await expect(john.locator("#transcript-lines li", { hasText: "Them" }).first()).toBeVisible();

  await john.getByRole("button", { name: "Leave" }).click();
  await expect(ana.getByRole("heading", { name: "They left" })).toBeVisible();
});

test("a third person waits until someone leaves", async () => {
  const [first, second, third] = await Promise.all([speaker("en.wav"), speaker("en.wav"), speaker("en.wav")]);
  await first.goto("/");
  await enter(first, "en");
  const link = await callLink(first);
  await second.goto(link);
  await enter(second, "en");
  await Promise.all([expectVideo(first), expectVideo(second)]);

  await third.goto(link);
  await enter(third, "en");
  await expect(third.getByRole("heading", { name: "already has two people" })).toBeVisible();
  await expect(third.locator("#remote")).toHaveJSProperty("srcObject", null);
  await expect(first.locator("#waiting")).toBeHidden();

  await second.getByRole("button", { name: "Leave" }).click();
  await expectVideo(third);
});
