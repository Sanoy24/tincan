import { LANGUAGES, type Language } from "../languages";

const CROSSING_MS = 7_500;

/**
 * One phrase slides back and forth over the line between two people and changes language as it crosses. Both sides
 * hold a copy at the same place on the page, and each side clips its own.
 */
export class Crossing {
  #you: HTMLElement;
  #them: HTMLElement;
  #other = 0;
  #others: Language[] = [];
  #stopped = false;

  constructor(you: HTMLElement, them: HTMLElement, language: Language) {
    this.#you = you;
    this.#them = them;
    this.setLanguage(language);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) void this.#run();
  }

  setLanguage(language: Language): void {
    // A different script every time reads better than alphabetical order.
    const order = ["es", "ja", "ar", "fr", "hi", "ko", "de", "zh", "uk", "pt", "th", "tr", "el", "he", "vi", "it"];
    this.#others = order
      .filter((code) => code !== language.code)
      .map((code) => LANGUAGES.find((l) => l.code === code)!);
    this.#write(this.#you, language);
    this.#write(this.#them, this.#others[this.#other % this.#others.length]!);
  }

  stop(): void {
    this.#stopped = true;
    for (const side of [this.#you, this.#them]) side.getAnimations().forEach((animation) => animation.cancel());
  }

  async #run(): Promise<void> {
    // Start on the seam so the first frame already shows both languages.
    await this.#slide(0, 1, CROSSING_MS / 2);
    for (let toYou = true; !this.#stopped; toYou = !toYou) {
      this.#write(this.#them, this.#others[++this.#other % this.#others.length]!);
      await this.#slide(toYou ? 1 : -1, toYou ? -1 : 1, CROSSING_MS);
    }
  }

  async #slide(from: number, to: number, duration: number): Promise<void> {
    // Off screen for the longer phrase: half the page plus half of its own width.
    const reach = (innerWidth + Math.max(this.#you.offsetWidth, this.#them.offsetWidth)) / 2;
    const frames = [from, to].map((at) => ({ transform: `translate(calc(-50% + ${at * reach}px), -50%)` }));
    const slides = [this.#you, this.#them].map((side) => side.animate(frames, { duration, easing: "linear" }).finished);
    await Promise.all(slides).catch(() => {});
  }

  #write(side: HTMLElement, language: Language): void {
    side.textContent = language.hello;
    side.lang = language.code;
    side.dir = "auto";
  }
}
