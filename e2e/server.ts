/**
 * Everything the browser tests need from the network, on one local port:
 * a minimal Nostr relay for signalling, and speech models cached in .cache/models.
 */
import { createReadStream } from "node:fs";
import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";

const PORT = 7447;
const MODELS =
  "https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models";
const CACHE = join(import.meta.dirname, "../.cache/models");

type Filter = Record<string, unknown[] | number | undefined>;
type NostrEvent = { id: string; kind: number; pubkey: string; tags: string[][] };

const http = createServer(async (request, response) => {
  response.setHeader("access-control-allow-origin", "*");
  const name = /^\/models\/([\w-]+\.\w+\.gz)$/.exec(request.url ?? "")?.[1];
  if (!name) return void response.writeHead(request.url === "/" ? 200 : 404).end();
  try {
    const path = join(CACHE, name);
    if (!(await stat(path).catch(() => null))) await download(name, path);
    response.setHeader("content-length", (await stat(path)).size);
    createReadStream(path).pipe(response);
  } catch (error) {
    response.writeHead(502).end(String(error));
  }
});

async function download(name: string, path: string): Promise<void> {
  const upstream = await fetch(`${MODELS}/${name}`);
  if (!upstream.ok) throw new Error(`${name}: HTTP ${upstream.status}`);
  await mkdir(CACHE, { recursive: true });
  const partial = `${path}.${crypto.randomUUID()}`;
  await writeFile(partial, new Uint8Array(await upstream.arrayBuffer()));
  await rename(partial, path);
}

const subscriptions = new Map<WebSocket, Map<string, Filter[]>>();

new WebSocketServer({ server: http }).on("connection", (socket) => {
  const own = new Map<string, Filter[]>();
  subscriptions.set(socket, own);
  socket.on("close", () => subscriptions.delete(socket));
  socket.on("message", (raw) => {
    const [type, first, ...rest] = JSON.parse(String(raw));
    if (type === "REQ") {
      own.set(first, rest);
      socket.send(JSON.stringify(["EOSE", first]));
    } else if (type === "CLOSE") {
      own.delete(first);
    } else if (type === "EVENT") {
      socket.send(JSON.stringify(["OK", first.id, true, ""]));
      broadcast(first);
    }
  });
});

function broadcast(event: NostrEvent): void {
  for (const [socket, own] of subscriptions)
    for (const [id, filters] of own)
      if (filters.some((filter) => matches(filter, event))) socket.send(JSON.stringify(["EVENT", id, event]));
}

function matches(filter: Filter, event: NostrEvent): boolean {
  if (Array.isArray(filter.kinds) && !filter.kinds.includes(event.kind)) return false;
  return Object.entries(filter).every(
    ([key, values]) =>
      !key.startsWith("#") ||
      !Array.isArray(values) ||
      event.tags.some(([name, value]) => name === key.slice(1) && values.includes(value)),
  );
}

http.listen(PORT, "127.0.0.1");
