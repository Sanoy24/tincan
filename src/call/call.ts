import { joinRoom, type MessageAction, type Room } from "trystero";
import type { CallLink } from "./link";
import { parseCaption, parseHello, type Caption, type Hello } from "./protocol";

const APP_ID = "tincan-v1";
const relays = import.meta.env.VITE_RELAYS?.split(",").filter(Boolean);

export interface CallHandlers {
  onJoin(): void;
  onHello(hello: Hello): void;
  onStream(stream: MediaStream): void;
  onCaption(caption: Caption): void;
  onLeave(): void;
  onError(message: string): void;
}

/**
 * A direct connection between two browsers. Public Nostr relays introduce them to each other; after that, video,
 * audio and captions flow peer to peer.
 */
export class Call {
  #room: Room;
  #captions: MessageAction<Caption>;
  #peer: string | undefined;

  constructor(link: CallLink, hello: Hello, stream: MediaStream, handlers: CallHandlers) {
    this.#room = joinRoom(
      {
        appId: APP_ID,
        password: link.key,
        identity: "none",
        maxUsers: 2,
        ...(relays?.length ? { relayConfig: { urls: relays } } : {}),
      },
      link.room,
    );
    const hellos = this.#room.makeAction<Hello>("hello");
    this.#captions = this.#room.makeAction<Caption>("caption");

    const fromPeer = (peerId: string) => peerId === this.#peer;

    hellos.onMessage((data, { peerId }) => {
      const parsed = parseHello(data);
      if (parsed && fromPeer(peerId)) handlers.onHello(parsed);
    });
    this.#captions.onMessage((data, { peerId }) => {
      const parsed = parseCaption(data);
      if (parsed && fromPeer(peerId)) handlers.onCaption(parsed);
    });
    this.#room.onPeerStream((remote, { peerId }) => {
      if (fromPeer(peerId)) handlers.onStream(remote);
    });
    this.#room.onPeerJoin(({ peerId }) => {
      if (this.#peer) return;
      this.#peer = peerId;
      handlers.onJoin();
      const target = { target: peerId };
      Promise.all([hellos.send(hello, target), this.#room.addStream(stream, target)]).catch(() =>
        handlers.onError("Lost the connection while starting the call."),
      );
    });
    this.#room.onPeerLeave(({ peerId }) => {
      if (!fromPeer(peerId)) return;
      this.#peer = undefined;
      handlers.onLeave();
    });
    this.#room.onError((error) => {
      if (error.code === "room-full") handlers.onError("This call already has two people in it.");
      else if (error.code === "peer-connect-failed")
        handlers.onError("Could not reach the other person directly. One of your networks may block peer-to-peer calls.");
      else if (error.code === "relay-failed") handlers.onError("Could not reach the relays that connect calls.");
      else console.warn("call:", error.code, error.message);
    });
  }

  sendCaption(caption: Caption): void {
    if (!this.#peer) return;
    // A send only fails when the peer is leaving, which onPeerLeave reports.
    this.#captions.send(caption, { target: this.#peer }).catch(() => {});
  }

  leave(): Promise<void> {
    return this.#room.leave();
  }
}
