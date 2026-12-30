import { Engine, SAMPLE_RATE, type Session } from "./engine";
import { fetchModel } from "./models";
import { UtteranceBuilder, type Utterance } from "./utterances";

export type ToWorker =
  | { type: "load"; pack: string; engineUrl: string }
  | { type: "start"; lang: string }
  | { type: "audio"; pcm: Float32Array }
  | { type: "stop" };

export type FromWorker =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "utterances"; utterances: Utterance[] }
  | { type: "error"; message: string };

let engine: Engine | undefined;
let session: Session | undefined;
const builder = new UtteranceBuilder();

const send = (message: FromWorker) => postMessage(message);

function emit(utterances: Utterance[]): void {
  if (utterances.length) send({ type: "utterances", utterances });
}

async function compile(baseUrl: string): Promise<WebAssembly.Module> {
  const load = async (name: string) => WebAssembly.compile(await (await fetch(new URL(name, baseUrl))).arrayBuffer());
  // Relaxed SIMD is faster where the browser has it.
  return load("tinyasr-relaxed.wasm").catch(() => load("tinyasr.wasm"));
}

async function load(pack: string, engineUrl: string): Promise<void> {
  const [module, model, vad] = await Promise.all([
    compile(engineUrl),
    fetchModel(`${pack}.tzf`, (loaded, total) => send({ type: "progress", loaded, total })),
    fetchModel("silero_vad.onnx"),
  ]);
  engine = new Engine(module, model, vad);
  send({ type: "ready" });
}

function stop(): void {
  if (session) emit(builder.finish(session.finish()));
  session = undefined;
}

addEventListener("message", async ({ data }: MessageEvent<ToWorker>) => {
  try {
    switch (data.type) {
      case "load":
        await load(data.pack, data.engineUrl);
        break;
      case "start":
        stop();
        session = engine?.open(data.lang);
        break;
      case "audio":
        if (session) emit(builder.push(session.push(data.pcm), data.pcm.length / SAMPLE_RATE));
        break;
      case "stop":
        stop();
        break;
    }
  } catch (error) {
    send({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
});
