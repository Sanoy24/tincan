import type { Language } from "../languages";
import { SAMPLE_RATE } from "./engine";
import type { Progress } from "./models";
import type { Utterance } from "./utterances";
import type { FromWorker, ToWorker } from "./worker";

const asset = (path: string) => new URL(path, document.baseURI).href;

/** Transcribes a microphone track on this device. */
export class Transcriber {
  onUtterance: (utterance: Utterance) => void = () => {};
  onError: (message: string) => void = () => {};

  #worker: Worker;
  #language: Language;
  #context: AudioContext | undefined;
  #running = false;

  private constructor(worker: Worker, language: Language) {
    this.#worker = worker;
    this.#language = language;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === "utterances") data.utterances.forEach((utterance) => this.onUtterance(utterance));
      if (data.type === "error") this.onError(data.message);
    };
  }

  static load(language: Language, onProgress: Progress): Promise<Transcriber> {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    return new Promise((resolve, reject) => {
      const fail = (message: string) => {
        worker.terminate();
        reject(new Error(message));
      };
      worker.onerror = (event) => fail(event.message || "The speech worker failed to start");
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === "progress") onProgress(data.loaded, data.total);
        if (data.type === "error") fail(data.message);
        if (data.type === "ready") resolve(new Transcriber(worker, language));
      };
      const message: ToWorker = { type: "load", pack: language.pack, engineUrl: asset("engine/") };
      worker.postMessage(message);
    });
  }

  async listen(stream: MediaStream): Promise<void> {
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    this.#context = context;
    await context.audioWorklet.addModule(asset("capture.js"));
    const capture = new AudioWorkletNode(context, "capture", {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
    });
    capture.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (this.#running) this.#send({ type: "audio", pcm: data }, [data.buffer]);
    };
    context.createMediaStreamSource(stream).connect(capture);
    this.resume();
  }

  resume(): void {
    if (this.#running) return;
    this.#running = true;
    this.#send({ type: "start", lang: this.#language.asr ?? this.#language.code });
  }

  /** Finishes the current sentence and stops listening. */
  pause(): void {
    if (!this.#running) return;
    this.#running = false;
    this.#send({ type: "stop" });
  }

  close(): void {
    this.#running = false;
    this.#worker.terminate();
    void this.#context?.close();
  }

  #send(message: ToWorker, transfer: Transferable[] = []): void {
    this.#worker.postMessage(message, transfer);
  }
}
