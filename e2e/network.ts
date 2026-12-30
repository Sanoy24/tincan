/**
 * A bad network for browser tests. Chrome's own throttling leaves WebRTC alone, so every packet of a call goes
 * through a local UDP relay that has a speed limit, like a weak mobile connection.
 */
import { createSocket, type Socket } from "node:dgram";
import type { Page } from "@playwright/test";

/** How long packets may queue before they are dropped. */
const MAX_QUEUE_MS = 400;
/** IP and UDP headers count against the limit too. */
const HEADER_BYTES = 28;

export class WeakNetwork {
  /** Limit for each direction, in kilobits per second. */
  kbps = Infinity;
  bytes = 0;
  #sockets: Socket[] = [];
  #freeAt = { out: 0, back: 0 };

  /** Call before either page loads. Both browsers need --allow-loopback-in-peer-connection. */
  async connect(caller: Page, callee: Page): Promise<void> {
    await caller.exposeFunction("relayPort", (port: number) => this.#open(port));
    // The caller only learns relay addresses. The callee learns none, and answers whoever knocks.
    await caller.addInitScript(rewriteCandidates, true);
    await callee.addInitScript(rewriteCandidates, false);
  }

  close(): void {
    for (const socket of this.#sockets.splice(0)) socket.close();
  }

  #open(target: number): Promise<number> {
    const socket = createSocket("udp4");
    this.#sockets.push(socket);
    let caller: number | undefined;
    socket.on("error", () => {});
    socket.on("message", (packet, { port }) => {
      const back = port === target;
      if (!back) caller = port;
      const to = back ? caller : target;
      if (to) this.#pass(socket, packet, to, back ? "back" : "out");
    });
    return new Promise((resolve) => socket.bind(0, "127.0.0.1", () => resolve(socket.address().port)));
  }

  #pass(socket: Socket, packet: Buffer, port: number, direction: "out" | "back"): void {
    const now = performance.now();
    const start = Math.max(now, this.#freeAt[direction]);
    if (start - now > MAX_QUEUE_MS) return;
    const size = packet.length + HEADER_BYTES;
    this.bytes += size;
    this.#freeAt[direction] = start + (size * 8) / this.kbps;
    const send = () => this.#sockets.includes(socket) && socket.send(packet, port, "127.0.0.1");
    const delay = this.#freeAt[direction] - now;
    if (delay < 1) send();
    else setTimeout(send, delay);
  }
}

/** Runs in the page. */
function rewriteCandidates(relayed: boolean): void {
  const { relayPort } = window as unknown as { relayPort(port: number): Promise<number> };
  const rewrite = async (line: string): Promise<string | undefined> => {
    const parts = line.split(" ");
    if (!relayed || parts[2]?.toLowerCase() !== "udp" || parts[4] !== "127.0.0.1") return undefined;
    parts[5] = String(await relayPort(Number(parts[5])));
    return parts.join(" ");
  };
  const { setRemoteDescription, addIceCandidate } = RTCPeerConnection.prototype as {
    setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void>;
    addIceCandidate(candidate: RTCIceCandidateInit): Promise<void>;
  };
  RTCPeerConnection.prototype.setRemoteDescription = async function (description: RTCSessionDescriptionInit) {
    const lines = await Promise.all(
      (description.sdp ?? "").split("\r\n").map((line) => (line.startsWith("a=candidate:") ? rewrite(line) : line)),
    );
    const sdp = lines.filter((line) => line !== undefined).join("\r\n");
    return setRemoteDescription.call(this, { type: description.type, sdp });
  };
  RTCPeerConnection.prototype.addIceCandidate = async function (candidate?: RTCIceCandidateInit | null) {
    if (!candidate?.candidate) return;
    const line = await rewrite(candidate.candidate);
    if (line) await addIceCandidate.call(this, { ...candidate, candidate: line });
  };
}
