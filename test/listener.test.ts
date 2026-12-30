import { describe, expect, it } from "vitest";
import { SAMPLE_RATE, type Session, type SpeechEvent } from "../src/speech/engine";
import { Listener } from "../src/speech/listener";

const word = (text: string) => ({ text, start: 0, end: 0 });
const partial = (...words: string[]): SpeechEvent => ({ type: "partial", open: words.map(word), tail: [] });
const tenth = () => new Float32Array(SAMPLE_RATE / 10);

function setup() {
  const sessions: { chunks: number; closed: boolean }[] = [];
  let next: SpeechEvent[] = [];
  const listener = new Listener((): Session => {
    const session = { chunks: 0, closed: false };
    sessions.push(session);
    return {
      push: () => (session.chunks++, next.splice(0)),
      finish: () => [],
      close: () => void (session.closed = true),
    };
  });
  const hear = (seconds: number, ...events: SpeechEvent[]) => {
    next = events;
    return Array.from({ length: Math.round(seconds * 10) }, () => listener.push(tenth())).flat();
  };
  return { sessions, hear };
}

describe("Listener", () => {
  it("starts fresh after a silence, and hears the last second again", () => {
    const { sessions, hear } = setup();
    hear(2.8);
    expect(sessions).toHaveLength(1);
    expect(hear(0.3).filter(({ type }) => type === "eou")).toHaveLength(1);
    expect(sessions).toHaveLength(2);
    expect(sessions[0]!.closed).toBe(true);
    expect(sessions[1]!.chunks).toBeGreaterThanOrEqual(10);
    expect(sessions[1]!.chunks).toBeLessThanOrEqual(12);
  });

  it("never interrupts a sentence", () => {
    const { sessions, hear } = setup();
    hear(20, partial("so", "then"));
    expect(sessions).toHaveLength(1);
    hear(2, partial(), { type: "commit", words: [word("then.")] });
    expect(sessions).toHaveLength(1);
    hear(2);
    expect(sessions).toHaveLength(2);
  });
});
