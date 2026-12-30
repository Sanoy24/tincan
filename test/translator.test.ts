import { afterEach, describe, expect, it, vi } from "vitest";
import { CaptionTranslator, type TranslatorStatus } from "../src/translate/translator";

/** Stands in for the browser's Translator. Each call to `finish` completes the oldest translation. */
function fakeBrowser({ availability = "available", createError }: { availability?: string; createError?: Error } = {}) {
  const pending: { text: string; resolve: (text: string) => void }[] = [];
  const started: string[] = [];
  vi.stubGlobal("Translator", {
    availability: async () => availability,
    create: async () => {
      if (createError) throw createError;
      return {
        destroy() {},
        translate: (text: string) =>
          new Promise<string>((resolve) => {
            started.push(text);
            pending.push({ text, resolve });
          }),
      };
    },
  });
  const finish = async () => {
    const job = pending.shift()!;
    job.resolve(`<${job.text}>`);
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { started, finish };
}

async function start(from = "es", to = "en") {
  const translator = new CaptionTranslator(from, to);
  const statuses: TranslatorStatus[] = [];
  const results: [number, string, boolean][] = [];
  translator.onStatus = (status) => statuses.push(status);
  translator.onTranslated = (...result) => results.push(result);
  await translator.start();
  return { translator, statuses, results };
}

afterEach(() => vi.unstubAllGlobals());

describe("CaptionTranslator", () => {
  it("translates every final sentence in order", async () => {
    const browser = fakeBrowser();
    const { translator, results } = await start();
    translator.translate({ id: 0, text: "uno", final: true });
    translator.translate({ id: 1, text: "dos", final: true });
    await browser.finish();
    await browser.finish();
    expect(results).toEqual([
      [0, "<uno>", true],
      [1, "<dos>", true],
    ]);
  });

  it("drops partials that went stale while it was busy", async () => {
    const browser = fakeBrowser();
    const { translator } = await start();
    for (const text of ["a", "a b", "a b c"]) translator.translate({ id: 0, text, final: false });
    await browser.finish();
    expect(browser.started).toEqual(["a", "a b c"]);
  });

  it("does not translate a partial once its final text is queued", async () => {
    const browser = fakeBrowser();
    const { translator } = await start();
    translator.translate({ id: 0, text: "busy", final: true });
    translator.translate({ id: 1, text: "hal", final: false });
    translator.translate({ id: 1, text: "half done.", final: true });
    await browser.finish();
    await browser.finish();
    expect(browser.started).toEqual(["busy", "half done."]);
  });

  it("keeps sentences that arrive before the translator is ready", async () => {
    const browser = fakeBrowser();
    const translator = new CaptionTranslator("es", "en");
    translator.translate({ id: 0, text: "temprano", final: true });
    await translator.start();
    expect(browser.started).toEqual(["temprano"]);
  });

  it("asks for a click when the browser demands one", async () => {
    fakeBrowser({ availability: "downloadable", createError: new DOMException("", "NotAllowedError") });
    expect((await start()).statuses.at(-1)).toBe("needs-click");
  });

  it("reports pairs the browser cannot translate", async () => {
    fakeBrowser({ availability: "unavailable" });
    expect((await start()).statuses).toEqual(["unsupported"]);
  });

  it("reports browsers without a translator", async () => {
    expect((await start()).statuses).toEqual(["unsupported"]);
  });

  it("stays out of the way when both speak the same language", async () => {
    const browser = fakeBrowser();
    const { translator, statuses } = await start("en", "en");
    translator.translate({ id: 0, text: "hi", final: true });
    expect(statuses).toEqual(["same-language"]);
    expect(browser.started).toEqual([]);
  });
});
