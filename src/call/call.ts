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
  /** Two other people are already talking. The call connects by itself once one of them leaves. */
  onBusy(): void;
  onError(message: string): void;
}

/**
 * A direct connection between two browsers. Public Nostr relays introduce them to each other; after that, video,
 * audio and captions flow peer to peer.
 *
 * Anyone else who opens the link is told the call is busy and gets no media. They stay in line, so a person whose
 * browser crashed gets back in as soon as their old connection times out.
 */
export class Call {
  #room: Room;
  #hello: Hello;
  #stream: MediaStream;
  #handlers: CallHandlers;
  #hellos: MessageAction<Hello>;
  #busy: MessageAction<true>;
  #captions: MessageAction<Caption>;
  #peer: string | undefined;
  #waiting = new Set<string>();
  #remoteStreams = new Map<string, MediaStream>();

  constructor(link: CallLink, hello: Hello, stream: MediaStream, handlers: CallHandlers) {
    this.#hello = hello;
    this.#stream = stream;
    this.#handlers = handlers;
    this.#room = joinRoom(
      {
        appId: APP_ID,
        password: link.key,
        identity: "none",
        ...(relays?.length ? { relayConfig: { urls: relays } } : {}),
      },
      link.room,
    );
    this.#hellos = this.#room.makeAction<Hello>("hello");
    this.#busy = this.#room.makeAction<true>("busy");
    this.#captions = this.#room.makeAction<Caption>("caption");

    this.#hellos.onMessage((data, { peerId }) => {
      const parsed = parseHello(data);
      if (!parsed) return;
      if (!this.#peer) this.#connect(peerId);
      if (peerId === this.#peer) handlers.onHello(parsed);
    });
    this.#busy.onMessage((_, { peerId }) => {
      if (peerId !== this.#peer) return;
      this.#disconnect();
      handlers.onBusy();
    });
    this.#captions.onMessage((data, { peerId }) => {
      const parsed = parseCaption(data);
      if (parsed && peerId === this.#peer) handlers.onCaption(parsed);
    });
    this.#room.onPeerStream((remote, { peerId }) => {
      this.#remoteStreams.set(peerId, remote);
      if (peerId === this.#peer) handlers.onStream(remote);
    });
    this.#room.onPeerJoin(({ peerId }) => {
      if (!this.#peer) return this.#connect(peerId);
      if (peerId === this.#peer) return;
      this.#waiting.add(peerId);
      this.#busy.send(true, { target: peerId }).catch(ignore);
    });
    this.#room.onPeerLeave(({ peerId }) => {
      this.#waiting.delete(peerId);
      this.#remoteStreams.delete(peerId);
      if (peerId !== this.#peer) return;
      this.#peer = undefined;
      handlers.onLeave();
      const next = this.#waiting.values().next().value;
      if (next) this.#connect(next);
    });
    this.#room.onError((error) => {
      if (this.#peer) return console.warn("call:", error.code, error.message);
      if (error.code === "peer-connect-failed")
        handlers.onError(
          "Could not reach the other person directly. One of your networks may block peer-to-peer calls.",
        );
      else if (error.code === "relay-failed") handlers.onError("Could not reach the relays that connect calls.");
      else console.warn("call:", error.code, error.message);
    });
  }

  sendCaption(caption: Caption): void {
    if (this.#peer) this.#captions.send(caption, { target: this.#peer }).catch(ignore);
  }

  leave(): Promise<void> {
    return this.#room.leave();
  }

  #connect(peerId: string): void {
    this.#peer = peerId;
    this.#waiting.delete(peerId);
    this.#handlers.onJoin();
    this.#hellos.send(this.#hello, { target: peerId }).catch(ignore);
    this.#room.addStream(this.#stream, { target: peerId }).catch(ignore);
    const remote = this.#remoteStreams.get(peerId);
    if (remote) this.#handlers.onStream(remote);
  }

  #disconnect(): void {
    if (this.#peer) this.#room.removeStream(this.#stream, { target: this.#peer });
    this.#peer = undefined;
  }
}

/** Sends only fail when the peer is going away, and onPeerLeave reports that. */
const ignore = () => {};
