import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Voice } from "../src/speech/voice";

interface Said {
  text: string;
  onend?: () => void;
}
let said: Said[];

beforeEach(() => {
  said = [];
  vi.useFakeTimers();
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(public text: string) {}
    },
  );
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => [
      { lang: "en-US", localService: true },
      { lang: "nb-NO", localService: true },
      { lang: "fr-FR", localService: false },
    ],
    speak: (utterance: Said) => said.push(utterance),
    cancel: () => {},
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Voice", () => {
  it("only uses voices that work without a connection", () => {
    const voice = new Voice();
    expect([voice.can("en"), voice.can("no"), voice.can("fr"), voice.can("ja")]).toEqual([true, true, false, false]);
  });

  it("says one thing at a time and reports when it speaks", () => {
    const voice = new Voice();
    const states: boolean[] = [];
    voice.onSpeaking = (speaking) => states.push(speaking);
    voice.say("one", "en");
    voice.say("two", "en");
    expect(said.map(({ text }) => text)).toEqual(["one"]);
    said[0]!.onend!();
    expect(said.map(({ text }) => text)).toEqual(["one", "two"]);
    said[1]!.onend!();
    expect(states).toEqual([true, false, true, false]);
  });

  it("waits until the person here stops talking", () => {
    const voice = new Voice();
    voice.hold(false);
    voice.say("hello", "en");
    vi.advanceTimersByTime(1_000);
    voice.hold(false);
    vi.advanceTimersByTime(1_000);
    expect(said).toHaveLength(0);
    vi.advanceTimersByTime(500);
    expect(said).toHaveLength(1);
  });

  it("takes its turn soon after a finished sentence", () => {
    const voice = new Voice();
    voice.hold(false);
    voice.say("hello", "en");
    voice.hold(true);
    vi.advanceTimersByTime(300);
    expect(said).toHaveLength(1);
  });

  it("skips old sentences instead of falling behind", () => {
    const voice = new Voice();
    for (const text of ["1", "2", "3", "4", "5", "6"]) voice.say(text, "en");
    for (let i = 0; i < said.length; i++) said[i]!.onend!();
    expect(said.map(({ text }) => text)).toEqual(["1", "4", "5", "6"]);
  });
});
