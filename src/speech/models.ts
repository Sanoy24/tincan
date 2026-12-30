/** Downloads speech models once and keeps them in Cache Storage. */

const REVISION = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239";
const BASE_URL =
  import.meta.env.VITE_MODELS_URL ?? `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${REVISION}/models`;
const CACHE = "tincan-models-v1";

export type Progress = (loaded: number, total: number) => void;

export async function fetchModel(name: string, onProgress?: Progress): Promise<Uint8Array> {
  const url = `${BASE_URL}/${name}.gz`;
  const cache = await openCache();
  const cached = await cache?.match(url);
  if (cached) return gunzip(await cached.blob());

  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not download the speech model (HTTP ${response.status})`);
  const total = Number(response.headers.get("content-length")) || 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loaded = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array<ArrayBuffer>>) {
    chunks.push(chunk);
    loaded += chunk.length;
    onProgress?.(loaded, Math.max(total, loaded));
  }
  const blob = new Blob(chunks);
  // Unpack first: a truncated download throws here and never reaches the cache.
  const model = await gunzip(blob);
  await cache?.put(url, new Response(blob)).catch(() => {}); // Out of quota: download again next time.
  return model;
}

async function openCache(): Promise<Cache | undefined> {
  try {
    return await caches.open(CACHE);
  } catch {
    return undefined; // Some private windows have no Cache Storage.
  }
}

/** Some servers unpack .gz files in transit, so check the magic number. */
async function gunzip(blob: Blob): Promise<Uint8Array> {
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const packed = magic[0] === 0x1f && magic[1] === 0x8b;
  const stream = packed ? blob.stream().pipeThrough(new DecompressionStream("gzip")) : blob.stream();
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
