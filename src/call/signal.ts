/** What someone is sending: everything, sound without video, or only captions. */
export type Signal = "full" | "voice" | "text";

const LEVELS: readonly Signal[] = ["text", "voice", "full"];

export interface Sample {
  /** Chrome's estimate of what the connection can carry. */
  kbps?: number | undefined;
  /** Share of our packets that never arrived, 0 to 1. */
  loss: number;
  /** Seconds packets spend waiting in line, on top of the usual travel time. */
  queue: number;
}

/** Below this, video is a smear that only takes room from the sound. */
const VIDEO_KBPS = 120;
const VIDEO_LOSS = 0.15;
const VOICE_LOSS = 0.1;
const LONG_QUEUE = 0.5;
const CLEAR_QUEUE = 0.2;
/** A short hiccup shouldn't change the call. */
const WEAK_SECONDS = 4;
/** Reports lag, so ignore what still describes the level before. */
const SETTLE_SECONDS = 3;
/** The bandwidth estimate climbs slowly after video comes back. */
const RAMP_SECONDS = 12;
const FIRST_RETRY = 10;
const LAST_RETRY = 120;

/**
 * Decides what to send, one sample per second. Steps down when the connection stays weak. Nothing measures room for
 * media that isn't being sent, so the way back up is to try, and to wait twice as long after each failure.
 */
export class SignalJudge {
  signal: Signal = "full";
  #since = 0;
  #weak = 0;
  #clear = 0;
  #retry = FIRST_RETRY;
  #trial = false;

  update({ kbps = Infinity, loss, queue }: Sample): Signal {
    this.#since++;
    if (this.#since <= SETTLE_SECONDS) return this.signal;

    const slow = this.signal === "full" && kbps < VIDEO_KBPS && !(this.#trial && this.#since <= RAMP_SECONDS);
    const lossy = this.signal !== "text" && loss > (this.signal === "full" ? VIDEO_LOSS : VOICE_LOSS);
    const weak = slow || lossy || queue > LONG_QUEUE;
    this.#weak = weak ? this.#weak + 1 : 0;
    this.#clear = weak || queue > CLEAR_QUEUE ? 0 : this.#clear + 1;

    if (this.#trial && this.#since > RAMP_SECONDS + WEAK_SECONDS) {
      this.#trial = false;
      this.#retry = FIRST_RETRY;
    }
    if (this.#weak >= WEAK_SECONDS && this.signal !== "text") {
      if (this.#trial) this.#retry = Math.min(this.#retry * 2, LAST_RETRY);
      this.#step(-1);
    } else if (this.#clear >= this.#retry && this.signal !== "full") {
      this.#step(1);
      this.#trial = true;
    }
    return this.signal;
  }

  #step(by: 1 | -1): void {
    this.signal = LEVELS[LEVELS.indexOf(this.signal) + by]!;
    this.#trial = false;
    this.#since = this.#weak = this.#clear = 0;
  }
}

/** Reads one sample per call from a live connection. */
export class SignalMeter {
  #connection: RTCPeerConnection;
  #bestTrip = Infinity;

  constructor(connection: RTCPeerConnection) {
    this.#connection = connection;
  }

  async sample(): Promise<Sample> {
    let kbps: number | undefined;
    let loss = 0;
    let trip = 0;
    for (const stat of (await this.#connection.getStats()).values()) {
      if (stat.type === "candidate-pair" && stat.nominated && stat.state === "succeeded") {
        if (stat.availableOutgoingBitrate) kbps = stat.availableOutgoingBitrate / 1000;
        trip = Math.max(trip, stat.currentRoundTripTime ?? 0);
      }
      if (stat.type === "remote-inbound-rtp") loss = Math.max(loss, stat.fractionLost ?? 0);
    }
    if (trip) this.#bestTrip = Math.min(this.#bestTrip, trip);
    return { kbps, loss, queue: trip ? trip - this.#bestTrip : 0 };
  }
}

/** Pauses or resumes media without renegotiating, so it works on a connection that barely does. */
export async function applySignal(connection: RTCPeerConnection, signal: Signal): Promise<void> {
  const active = { video: signal === "full", audio: signal !== "text" };
  await Promise.all(
    connection.getSenders().map((sender) => {
      const parameters = sender.getParameters();
      if (!sender.track || !parameters.encodings?.length) return;
      for (const encoding of parameters.encodings) encoding.active = active[sender.track.kind as "audio" | "video"];
      return sender.setParameters(parameters);
    }),
  );
}
