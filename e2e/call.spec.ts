import { join } from "node:path";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

const browsers: Browser[] = [];
const errors: string[] = [];

/** Each speaker gets their own browser, because Chrome takes its fake microphone from a launch flag. */
async function speaker(voice: string): Promise<Page> {
  const browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${join(import.meta.dirname, "fixtures", voice)}`,
    ],
  });
  browsers.push(browser);
  const page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
  page.on("pageerror", (error) => errors.push(`${voice}: ${error}`));
  return page;
}

async function enter(page: Page, language: string): Promise<void> {
  await page.getByLabel("I speak").selectOption(language);
  await page.getByRole("button", { name: /call/ }).click();
}

async function callLink(page: Page): Promise<string> {
  const field = page.getByLabel("Call link");
  await expect(field).toHaveValue(/#[\w-]{11}\.[\w-]{22}$/);
  return field.inputValue();
}

/** Video frames are the only proof that two browsers are connected. */
const expectVideo = (page: Page) =>
  expect
    .poll(() => page.locator("#remote").evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 25_000 })
    .toBeGreaterThan(0);

test.afterEach(async () => {
  await Promise.all(browsers.splice(0).map((browser) => browser.close()));
  expect(errors.splice(0)).toEqual([]);
});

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
  await expect(ana.locator("#transcript-lines")).toContainText(/what your country can do for you/i);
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
