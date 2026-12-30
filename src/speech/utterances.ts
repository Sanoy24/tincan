import type { SpeechEvent, Word } from "./engine";

export interface Utterance {
  id: number;
  text: string;
  /** False while the words can still change. */
  final: boolean;
}

const SENTENCE_END = /[.?!。？！।۔؟]["'”’»)\]]*$/;
const TRAILING_OFF = /(\.\.\.|…)$/;
/** Someone who never pauses still gets translated. */
const MAX_WORDS = 40;

export function joinWords(words: readonly Word[]): string {
  let text = "";
  for (const word of words) text += (text && !word.join ? " " : "") + word.text;
  return text.trim();
}

/**
 * Turns the engine's word events into sentence-sized utterances. An utterance keeps its id from its first
 * unstable words to its final text, so a listener can replace what it already shows.
 */
export class UtteranceBuilder {
  #id = 0;
  #committed: Word[] = [];
  #open: Word[] = [];
  #shown = "";

  push(events: readonly SpeechEvent[]): Utterance[] {
    const out: Utterance[] = [];
    let ended = false;
    for (const event of events) {
      if (event.type === "partial") {
        this.#open = [...event.open, ...event.tail];
      } else if (event.type === "eou") {
        ended = event.p > 0.5;
      } else if (event.type === "commit") {
        this.#open = [];
        for (const word of event.words) {
          this.#committed.push(word);
          const complete = SENTENCE_END.test(word.text) && !TRAILING_OFF.test(word.text);
          if (complete || this.#committed.length >= MAX_WORDS) this.#finalize(out);
        }
      }
    }
    if (ended && !this.#open.length) this.#finalize(out);

    const text = joinWords([...this.#committed, ...this.#open]);
    if (text && text !== this.#shown) {
      this.#shown = text;
      out.push({ id: this.#id, text, final: false });
    }
    return out;
  }

  /** Closes whatever is still open, e.g. when the microphone is muted. */
  finish(events: readonly SpeechEvent[] = []): Utterance[] {
    const out = this.push(events).filter((utterance) => utterance.final);
    this.#committed.push(...this.#open);
    this.#open = [];
    this.#finalize(out);
    return out;
  }

  #finalize(out: Utterance[]): void {
    const text = joinWords(this.#committed);
    this.#committed = [];
    if (!text) return;
    out.push({ id: this.#id++, text, final: true });
    this.#shown = "";
  }
}
