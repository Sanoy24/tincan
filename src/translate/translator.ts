export type TranslatorStatus = "same-language" | "unsupported" | "needs-click" | "downloading" | "ready";

/** Result of translating one utterance; `text` is null when it could not be translated. */
export type OnTranslated = (id: number, text: string, final: boolean) => void;

interface Job {
  id: number;
  text: string;
  final: boolean;
}

/**
 * Translates incoming utterances with the browser's built-in Translator API.
 *
 * Final sentences are all translated, in order. Partial ones only matter while they are current, so just the
 * latest is kept and it waits until no final sentence is queued.
 */
export class CaptionTranslator {
  onStatus: (status: TranslatorStatus, progress?: number) => void = () => {};
  onTranslated: OnTranslated = () => {};

  #from: string;
  #to: string;
  #translator: Translator | undefined;
  #finals: Job[] = [];
  #partial: Job | undefined;
  #busy = false;
  #closed = false;

  constructor(from: string, to: string) {
    this.#from = from;
    this.#to = to;
  }

  /** Call again from a click if the status comes back as "needs-click". */
  async start(): Promise<void> {
    if (this.#from === this.#to) return this.onStatus("same-language");
    if (!("Translator" in globalThis)) return this.onStatus("unsupported");
    const pair = { sourceLanguage: this.#from, targetLanguage: this.#to };
    try {
      if ((await Translator.availability(pair)) === "unavailable") return this.onStatus("unsupported");
      this.onStatus("downloading"); // Chrome can take several seconds to report progress.
      const translator = await Translator.create({
        ...pair,
        monitor: (monitor) =>
          monitor.addEventListener("downloadprogress", (event) => this.onStatus("downloading", event.loaded)),
      });
      if (this.#closed) return translator.destroy();
      this.#translator = translator;
      this.onStatus("ready");
      void this.#drain();
    } catch (error) {
      // The first download of a language pair must come from a user gesture.
      const blocked = error instanceof DOMException && error.name === "NotAllowedError";
      this.onStatus(blocked ? "needs-click" : "unsupported");
    }
  }

  translate(job: Job): void {
    if (this.#from === this.#to) return;
    if (job.final) {
      this.#finals.push(job);
      if (this.#partial?.id === job.id) this.#partial = undefined;
    } else {
      this.#partial = job;
    }
    void this.#drain();
  }

  close(): void {
    this.#closed = true;
    this.#translator?.destroy();
    this.#translator = undefined;
  }

  async #drain(): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    while (this.#translator) {
      let job = this.#finals.shift();
      if (!job) {
        job = this.#partial;
        this.#partial = undefined;
      }
      if (!job) break;
      try {
        const text = await this.#translator.translate(job.text);
        if (!this.#closed) this.onTranslated(job.id, text, job.final);
      } catch {
        // The original stays on screen; the next sentence gets its own chance.
      }
    }
    this.#busy = false;
  }
}
