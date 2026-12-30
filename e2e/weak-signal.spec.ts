import { expect, test, type Page } from "@playwright/test";
import { WeakNetwork } from "./network";
import { callLink, enter, expectVideo, goHome, speaker } from "./people";

const network = new WeakNetwork();

test.afterEach(async () => {
  await goHome();
  network.close();
  network.kbps = Infinity;
});

/** Stands in for the system's voices, which differ between computers, and records what they are asked to say. */
async function stubVoices(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spoken: { text: string; micLive: boolean }[] = [];
    const microphone = () => (document.getElementById("self") as HTMLVideoElement).srcObject as MediaStream;
    Object.assign(window, {
      spoken,
      SpeechSynthesisUtterance: function (this: object, text: string) {
        Object.assign(this, { text });
      },
    });
    speechSynthesis.getVoices = () => [{ lang: "en-US", localService: true } as SpeechSynthesisVoice];
    speechSynthesis.speak = (utterance) => {
      spoken.push({ text: utterance.text, micLive: microphone().getAudioTracks()[0]!.enabled });
      setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 500);
    };
  });
}

const signal = (page: Page) => page.locator("#call").getAttribute("data-signal");
const spoken = (page: Page) =>
  page.evaluate(() => (window as unknown as { spoken: { text: string; micLive: boolean }[] }).spoken);

test("a call survives a connection too weak for sound", async () => {
  test.setTimeout(200_000);
  const loopback = "--allow-loopback-in-peer-connection";
  const [ana, john] = await Promise.all([speaker("en.wav", loopback), speaker("en.wav", loopback)]);
  await network.connect(ana, john);
  await stubVoices(ana);

  await ana.goto("/");
  await enter(ana, "en");
  await john.goto(await callLink(ana));
  await enter(john, "en");
  await Promise.all([expectVideo(ana), expectVideo(john)]);
  await expect(ana.locator("#captions li").first()).toBeVisible();

  network.kbps = 150;
  await expect.poll(() => signal(ana), { timeout: 25_000 }).toBe("voice");
  await expect(ana.locator("#status")).toContainText("Weak connection");
  await ana.screenshot({ path: test.info().outputPath("voice.png") });

  network.kbps = 25;
  await expect.poll(() => signal(ana), { timeout: 40_000 }).toBe("text");
  expect(await spoken(ana).then((all) => all.length)).toBe(0);

  // Words still arrive, get read out, and the microphone is off while the voice plays.
  await expect.poll(() => spoken(ana).then((all) => all.length), { timeout: 40_000 }).toBeGreaterThan(1);
  await ana.screenshot({ path: test.info().outputPath("text.png") });
  const all = await spoken(ana);
  expect(all.map(({ text }) => text).join(" ")).toMatch(/bread|time|love/i);
  expect(all.every(({ micLive }) => !micLive)).toBe(true);

  network.kbps = Infinity;
  await expect.poll(() => signal(ana), { timeout: 80_000 }).toBe("full");
  await expect(ana.locator("#status")).not.toContainText("eak connection");
});

test("both sides notice when the connection suddenly collapses", async () => {
  test.setTimeout(150_000);
  const loopback = "--allow-loopback-in-peer-connection";
  const [ana, john] = await Promise.all([speaker("en.wav", loopback), speaker("en.wav", loopback)]);
  await network.connect(ana, john);

  await ana.goto("/");
  await enter(ana, "en");
  await john.goto(await callLink(ana));
  await enter(john, "en");
  await Promise.all([expectVideo(ana), expectVideo(john)]);
  await ana.waitForTimeout(8_000); // Let the video reach its usual quality.

  network.kbps = 10;
  await Promise.all([ana, john].map((page) => expect.poll(() => signal(page), { timeout: 15_000 }).toBe("text")));
});
