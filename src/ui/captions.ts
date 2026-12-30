import type { Caption } from "../call/protocol";

const VISIBLE_LINES = 2;
const LINGER_MS = 7_000;

interface Line {
  caption: Caption;
  item: HTMLLIElement;
  text: HTMLParagraphElement;
  original: HTMLParagraphElement;
  timer?: ReturnType<typeof setTimeout>;
}

function paragraph(className: string, lang: string): HTMLParagraphElement {
  const element = document.createElement("p");
  element.className = className;
  element.lang = lang;
  element.dir = "auto";
  return element;
}

/** The other person's words: translated on top, as spoken underneath. */
export class CaptionView {
  #list: HTMLElement;
  #lines = new Map<number, Line>();
  #from = "";
  #to = "";

  constructor(list: HTMLElement) {
    this.#list = list;
  }

  reset(from = "", to = ""): void {
    for (const line of this.#lines.values()) clearTimeout(line.timer);
    this.#lines.clear();
    this.#list.replaceChildren();
    this.#from = from;
    this.#to = to;
  }

  show(caption: Caption): void {
    const line = this.#lines.get(caption.id) ?? this.#add(caption);
    line.caption = caption;
    if (line.original.isConnected) line.original.textContent = caption.text;
    else line.text.textContent = caption.text;
    this.#linger(line);
  }

  translate(id: number, text: string): void {
    const line = this.#lines.get(id);
    if (!line) return;
    line.text.textContent = text;
    line.text.lang = this.#to;
    if (!line.original.isConnected) line.item.append(line.original);
    line.original.textContent = line.caption.text;
    this.#linger(line);
  }

  #add(caption: Caption): Line {
    const item = document.createElement("li");
    const line: Line = {
      caption,
      item,
      text: paragraph("text", this.#from),
      original: paragraph("original", this.#from),
    };
    item.append(line.text);
    this.#list.append(item);
    this.#lines.set(caption.id, line);
    while (this.#lines.size > VISIBLE_LINES) this.#remove(this.#lines.keys().next().value!);
    return line;
  }

  #linger(line: Line): void {
    clearTimeout(line.timer);
    line.timer = setTimeout(() => this.#remove(line.caption.id), LINGER_MS);
  }

  #remove(id: number): void {
    const line = this.#lines.get(id);
    if (!line) return;
    clearTimeout(line.timer);
    line.item.remove();
    this.#lines.delete(id);
  }
}

/** Every finished sentence from both sides. */
export class TranscriptView {
  #list: HTMLElement;
  #empty: HTMLElement;
  #translations = new Map<number, HTMLParagraphElement>();

  constructor(list: HTMLElement, empty: HTMLElement) {
    this.#list = list;
    this.#empty = empty;
  }

  addOwn(text: string, lang: string): void {
    this.#add("You", text, lang);
  }

  addRemote(id: number, text: string, lang: string): void {
    this.#translations.set(id, this.#add("Them", text, lang));
  }

  translate(id: number, text: string, lang: string): void {
    const spoken = this.#translations.get(id);
    if (!spoken) return;
    this.#translations.delete(id);
    const translated = paragraph("text", lang);
    translated.textContent = text;
    spoken.className = "original";
    spoken.before(translated);
  }

  /** Utterance ids start over when someone rejoins. */
  forgetPeer(): void {
    this.#translations.clear();
  }

  #add(who: string, text: string, lang: string): HTMLParagraphElement {
    this.#empty.hidden = true;
    const item = document.createElement("li");
    item.classList.add(who === "You" ? "you" : "them");
    const name = document.createElement("p");
    name.className = "who";
    name.textContent = who;
    const spoken = paragraph("text", lang);
    spoken.textContent = text;
    item.append(name, spoken);
    this.#list.append(item);
    item.scrollIntoView({ block: "nearest" });
    return spoken;
  }
}
