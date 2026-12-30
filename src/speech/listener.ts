import { SAMPLE_RATE, type Session, type SpeechEvent } from "./engine";

/** The engine goes back over the silence before a sentence, so a long one makes the next words late. */
const QUIET_SECONDS = 3;
/** Heard again after a fresh start, in case someone began to speak just then. */
const REPLAY_SECONDS = 1;

/** Listens without end by starting a fresh session whenever nobody has spoken for a while. */
export class Listener {
  #open: () => Session;
  #session: Session;
  #recent: Float32Array[] = [];
  #quiet = 0;
  #speaking = false;

  constructor(open: () => Session) {
    this.#open = open;
    this.#session = open();
  }

  push(pcm: Float32Array): SpeechEvent[] {
    this.#remember(pcm);
    const events = this.#session.push(pcm);
    let words = false;
    for (const event of events) {
      if (event.type === "partial") this.#speaking = event.open.length + event.tail.length > 0;
      else if (event.type !== "eou") words ||= event.words.length > 0;
    }
    this.#quiet = words || this.#speaking ? 0 : this.#quiet + pcm.length / SAMPLE_RATE;
    if (this.#quiet < QUIET_SECONDS) return events;

    this.#session.close();
    this.#session = this.#open();
    this.#quiet = 0;
    const replayed = this.#recent.flatMap((chunk) => this.#session.push(chunk));
    return [...events, { type: "eou", at: 0, p: 1 }, ...replayed];
  }

  finish(): SpeechEvent[] {
    return this.#session.finish();
  }

  #remember(pcm: Float32Array): void {
    this.#recent.push(pcm);
    let samples = this.#recent.reduce((sum, chunk) => sum + chunk.length, 0);
    while (samples - this.#recent[0]!.length >= REPLAY_SECONDS * SAMPLE_RATE) samples -= this.#recent.shift()!.length;
  }
}
