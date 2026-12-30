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
/** The newest words are guesses the engine often corrects. Hold each one until it has stayed the same this long. */
export const SETTLE_SECONDS = 0.5;

interface Guess {
  key: string;
  /** Seconds of audio heard since the word took this form. */
  age: number;
}

export function joinWords(words: readonly Word[]): string {
  let text = "";
  for (const word of words) text += (text && !word.join ? " " : "") + word.text;
  return text.trim();
}

/** Case and punctuation keep shifting while someone speaks, and don't make it a different word. */
const wordKey = (word: Word) => word.text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "") || word.text;

/**
 * Turns the engine's word events into sentence-sized utterances. An utterance keeps its id from its first
 * unstable words to its final text, so a listener can replace what it already shows.
 */
export class UtteranceBuilder {
  #id = 0;
  #committed: Word[] = [];
  #open: Word[] = [];
  #guesses: Guess[] = [];
  #shown = "";
  #shownWords = 0;

  /** Call for every chunk of audio, even without events: words settle as time passes. */
  push(events: readonly SpeechEvent[], seconds: number): Utterance[] {
    const out: Utterance[] = [];
    let ended = false;
    for (const guess of this.#guesses) guess.age += seconds;
    for (const event of events) {
      if (event.type === "partial") {
        this.#open = [...event.open, ...event.tail];
        this.#guesses = this.#open.map((word, i) => {
          const key = wordKey(word);
          const before = this.#guesses[i];
          return before?.key === key ? before : { key, age: 0 };
        });
      } else if (event.type === "eou") {
        ended = event.p > 0.5;
      } else if (event.type === "commit") {
        this.#open = [];
        this.#guesses = [];
        for (const word of event.words) {
          this.#committed.push(word);
          const complete = SENTENCE_END.test(word.text) && !TRAILING_OFF.test(word.text);
          if (complete || this.#committed.length >= MAX_WORDS) this.#finalize(out);
        }
      }
    }
    if (ended && !this.#open.length) this.#finalize(out);

    const changing = this.#guesses.findIndex((guess) => guess.age < SETTLE_SECONDS);
    const words = [...this.#committed, ...(changing < 0 ? this.#open : this.#open.slice(0, changing))];
    const text = joinWords(words);
    // A correction waits for its replacement, so captions never shrink and grow back.
    if (text && text !== this.#shown && words.length >= this.#shownWords) {
      this.#shown = text;
      this.#shownWords = words.length;
      out.push({ id: this.#id, text, final: false });
    }
    return out;
  }

  /** Closes whatever is still open, e.g. when the microphone is muted. */
  finish(events: readonly SpeechEvent[] = []): Utterance[] {
    const out = this.push(events, 0).filter((utterance) => utterance.final);
    this.#committed.push(...this.#open);
    this.#open = [];
    this.#guesses = [];
    this.#finalize(out);
    return out;
  }

  #finalize(out: Utterance[]): void {
    const text = joinWords(this.#committed);
    this.#committed = [];
    if (!text) return;
    out.push({ id: this.#id++, text, final: true });
    this.#shown = "";
    this.#shownWords = 0;
  }
}
