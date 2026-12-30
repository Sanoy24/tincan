import { join } from "node:path";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

const browsers: Browser[] = [];
const errors: string[] = [];

/** Each speaker gets their own browser, because Chrome takes its fake microphone from a launch flag. */
export async function speaker(voice: string, ...flags: string[]): Promise<Page> {
  const browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${join(import.meta.dirname, "fixtures", voice)}`,
      ...flags,
    ],
  });
  browsers.push(browser);
  const page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
  page.on("pageerror", (error) => errors.push(`${voice}: ${error}`));
  return page;
}

export async function enter(page: Page, language: string): Promise<void> {
  await page.getByLabel("I speak").selectOption(language);
  await page.getByRole("button", { name: /call/ }).click();
}

export async function callLink(page: Page): Promise<string> {
  const field = page.getByLabel("Call link");
  await expect(field).toHaveValue(/#[\w-]{11}\.[\w-]{22}$/);
  return field.inputValue();
}

/** Video frames are the only proof that two browsers are connected. */
export const expectVideo = (page: Page) =>
  expect
    .poll(() => page.locator("#remote").evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 25_000 })
    .toBeGreaterThan(0);

/** Closes every browser, and fails the test if a page threw. */
export async function goHome(): Promise<void> {
  await Promise.all(browsers.splice(0).map((browser) => browser.close()));
  expect(errors.splice(0)).toEqual([]);
}
