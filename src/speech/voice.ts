/** Speech older than this many sentences is skipped; the captions still have it. */
const MAX_QUEUE = 3;
/** How long someone has to be quiet before the voice cuts in: longer in the middle of a sentence. */
const PAUSE_MS = 1_500;
const TURN_MS = 300;

/** Chrome lists Norwegian under the code for its written form. */
const VOICE_CODES: Record<string, string> = { no: "nb" };

/** Only voices stored on this device: the others need the connection that just failed. */
function findVoice(lang: string): SpeechSynthesisVoice | undefined {
  const code = VOICE_CODES[lang] ?? lang;
  return speechSynthesis.getVoices().find((voice) => voice.localService && voice.lang.split(/[-_]/)[0] === code);
}

/**
 * Reads captions aloud when sound can't get through. It takes turns: it waits until the person here stops talking,
 * and `onSpeaking` lets the caller silence the microphone, or the voice would be heard as theirs and sent back.
 */
export class Voice {
  onSpeaking: (speaking: boolean) => void = () => {};

  #queue: SpeechSynthesisUtterance[] = [];
  #speaking = false;
  #quietAt = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    speechSynthesis.getVoices(); // Chrome loads the list on first use.
  }

  get speaking(): boolean {
    return this.#speaking;
  }

  can(lang: string): boolean {
    return findVoice(lang) !== undefined;
  }

  say(text: string, lang: string): void {
    const voice = findVoice(lang);
    if (!voice) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    this.#queue.push(utterance);
    if (this.#queue.length > MAX_QUEUE) this.#queue.shift();
    this.#next();
  }

  /** Call whenever the person here says something. A finished sentence hands over the turn. */
  hold(finished: boolean): void {
    this.#quietAt = performance.now() + (finished ? TURN_MS : PAUSE_MS);
    this.#next();
  }

  stop(): void {
    this.#queue = [];
    clearTimeout(this.#timer);
    speechSynthesis.cancel();
    this.#setSpeaking(false);
  }

  #next(): void {
    clearTimeout(this.#timer);
    if (this.#speaking) return;
    const wait = this.#quietAt - performance.now();
    if (wait > 0 && this.#queue.length) {
      this.#timer = setTimeout(() => this.#next(), wait);
      return;
    }
    const utterance = this.#queue.shift();
    if (!utterance) return;
    const done = () => {
      if (!this.#speaking) return;
      this.#setSpeaking(false);
      this.#next();
    };
    utterance.onend = done;
    utterance.onerror = done;
    this.#setSpeaking(true);
    speechSynthesis.speak(utterance);
  }

  #setSpeaking(speaking: boolean): void {
    if (speaking === this.#speaking) return;
    this.#speaking = speaking;
    this.onSpeaking(speaking);
  }
}
