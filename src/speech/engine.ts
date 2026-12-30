/** Typed wrapper over TinyASR's C API, compiled to WebAssembly. Runs in a worker or in Node. */

export interface Word {
  text: string;
  start: number;
  end: number;
  /** True when no space goes before this word. */
  join?: boolean;
}

export type SpeechEvent =
  | { type: "commit" | "replace"; words: Word[] }
  | { type: "partial"; open: Word[]; tail: Word[] }
  | { type: "eou"; at: number; p: number };

interface Exports {
  memory: WebAssembly.Memory;
  tinyasr_alloc(size: number): number;
  tinyasr_dealloc(ptr: number, size: number): void;
  tinyasr_clock(): number;
  tinyasr_load(asr: number, asrLen: number, vad: number, vadLen: number, err: number, errLen: number): number;
  tinyasr_session_new(
    models: number,
    lang: number,
    clock: number,
    beam: number,
    lowCpu: number,
    err: number,
    errLen: number,
  ): number;
  tinyasr_session_push(session: number, pcm: number, samples: number): number;
  tinyasr_session_finish(session: number): number;
  tinyasr_session_free(session: number): void;
}

export const SAMPLE_RATE = 16_000;

const ERROR_BYTES = 512;
const GREEDY = 1;

export class Engine {
  #x: Exports;
  #models: number;

  constructor(module: WebAssembly.Module, model: Uint8Array, vad: Uint8Array) {
    const env = { now: () => performance.now() / 1000 };
    this.#x = new WebAssembly.Instance(module, { env }).exports as unknown as Exports;
    this.#models = this.#withBytes(model, (asr) =>
      this.#withBytes(vad, (v) =>
        this.#checked((err) => this.#x.tinyasr_load(asr, model.length, v, vad.length, err, ERROR_BYTES)),
      ),
    );
  }

  /** Starts a live session. `lang` is a TinyASR code. */
  open(lang: string): Session {
    const x = this.#x;
    const handle = this.#withBytes(new TextEncoder().encode(`${lang}\0`), (l) =>
      this.#checked((err) => x.tinyasr_session_new(this.#models, l, x.tinyasr_clock(), GREEDY, 0, err, ERROR_BYTES)),
    );
    let open = true;
    return {
      push: (pcm) => {
        if (!open) return [];
        const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
        return this.#withBytes(bytes, (p) => this.#events(x.tinyasr_session_push(handle, p, pcm.length)));
      },
      finish: () => {
        if (!open) return [];
        open = false;
        const events = this.#events(x.tinyasr_session_finish(handle));
        x.tinyasr_session_free(handle);
        return events;
      },
      close: () => {
        if (open) x.tinyasr_session_free(handle);
        open = false;
      },
    };
  }

  // Growing wasm memory detaches existing views, so take a fresh one on every access.
  #view(): Uint8Array {
    return new Uint8Array(this.#x.memory.buffer);
  }

  #string(ptr: number): string {
    const view = this.#view();
    return new TextDecoder().decode(view.subarray(ptr, view.indexOf(0, ptr)));
  }

  #events(ptr: number): SpeechEvent[] {
    return ptr ? (JSON.parse(this.#string(ptr)) as SpeechEvent[]) : [];
  }

  #withBytes<T>(bytes: Uint8Array, use: (ptr: number) => T): T {
    const ptr = this.#x.tinyasr_alloc(bytes.length);
    if (!ptr) throw new Error("Out of memory");
    this.#view().set(bytes, ptr);
    try {
      return use(ptr);
    } finally {
      this.#x.tinyasr_dealloc(ptr, bytes.length);
    }
  }

  #checked(call: (err: number) => number): number {
    return this.#withBytes(new Uint8Array(ERROR_BYTES), (err) => {
      const result = call(err);
      if (!result) throw new Error(this.#string(err) || "Speech engine call failed");
      return result;
    });
  }
}

export interface Session {
  /** Feeds 16 kHz mono samples in [-1, 1]. */
  push(pcm: Float32Array): SpeechEvent[];
  /** Flushes what is left and closes the session. */
  finish(): SpeechEvent[];
  /** Closes the session and drops what is left. */
  close(): void;
}
