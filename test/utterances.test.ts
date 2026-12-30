import { describe, expect, it } from "vitest";
import type { SpeechEvent, Word } from "../src/speech/engine";
import { UtteranceBuilder, joinWords } from "../src/speech/utterances";

const words = (text: string): Word[] => text.split(" ").map((t, i) => ({ text: t, start: i, end: i + 1 }));
const partial = (text: string): SpeechEvent => ({ type: "partial", open: words(text), tail: [] });
const commit = (text: string): SpeechEvent => ({ type: "commit", words: words(text) });

describe("joinWords", () => {
  it("honours the engine's join flag", () => {
    const characters = ["你", "好", "。"].map((text, i) => ({ text, start: i, end: i, join: i > 0 }));
    expect(joinWords(characters)).toBe("你好。");
  });
});

describe("UtteranceBuilder", () => {
  it("keeps one id from the first partial to the final text", () => {
    const builder = new UtteranceBuilder();
    expect(builder.push([partial("Hello the")])).toEqual([{ id: 0, text: "Hello the", final: false }]);
    expect(builder.push([commit("Hello there.")])).toEqual([{ id: 0, text: "Hello there.", final: true }]);
    expect(builder.push([partial("Next")])).toEqual([{ id: 1, text: "Next", final: false }]);
  });

  it("splits a commit that holds several sentences", () => {
    const out = new UtteranceBuilder().push([commit("One. Two? Three")]);
    expect(out).toEqual([
      { id: 0, text: "One.", final: true },
      { id: 1, text: "Two?", final: true },
      { id: 2, text: "Three", final: false },
    ]);
  });

  it("does not repeat an unchanged partial", () => {
    const builder = new UtteranceBuilder();
    builder.push([partial("Same")]);
    expect(builder.push([partial("Same")])).toEqual([]);
  });

  it("treats an ellipsis as a pause, not an ending", () => {
    const out = new UtteranceBuilder().push([commit("And then...")]);
    expect(out).toEqual([{ id: 0, text: "And then...", final: false }]);
  });

  it("closes a sentence without punctuation when the engine hears its end", () => {
    const builder = new UtteranceBuilder();
    builder.push([commit("no full stop")]);
    expect(builder.push([{ type: "eou", at: 1, p: 0.9 }])).toEqual([{ id: 0, text: "no full stop", final: true }]);
  });

  it("caps utterances from someone who never pauses", () => {
    const out = new UtteranceBuilder().push([commit(Array(45).fill("word").join(" "))]);
    expect(out.map((u) => u.final)).toEqual([true, false]);
  });

  it("finalizes open words on finish", () => {
    const builder = new UtteranceBuilder();
    builder.push([partial("cut off")]);
    expect(builder.finish()).toEqual([{ id: 0, text: "cut off", final: true }]);
    expect(builder.finish()).toEqual([]);
  });
});
