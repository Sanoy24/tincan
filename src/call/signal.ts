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
  /** Seconds since the other side last reported back. It does so every second. */
  silence?: number;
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
/** After a sudden collapse, wait longer: a failed attempt holds up the captions. */
const COLLAPSE_RETRY = 20;
/** This long without a word from the other side means nothing gets through. */
const SILENT_SECONDS = 5;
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

  update({ kbps = Infinity, loss, queue, silence = 0 }: Sample): Signal {
    this.#since++;
    if (this.#since <= SETTLE_SECONDS) return this.signal;

    // In a sudden collapse the bad news can't get through either: the numbers just stay at their last good value.
    if (this.signal !== "text" && Math.min(silence, this.#since) > SILENT_SECONDS) {
      if (this.#trial) this.#backOff();
      else this.#retry = Math.max(this.#retry, COLLAPSE_RETRY);
      this.#go("text");
      return this.signal;
    }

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
      if (this.#trial) this.#backOff();
      this.#step(-1);
    } else if (this.#clear >= this.#retry && this.signal !== "full") {
      this.#step(1);
      this.#trial = true;
    }
    return this.signal;
  }

  #backOff(): void {
    this.#retry = Math.min(this.#retry * 2, LAST_RETRY);
  }

  #step(by: 1 | -1): void {
    this.#go(LEVELS[LEVELS.indexOf(this.signal) + by]!);
  }

  #go(signal: Signal): void {
    this.signal = signal;
    this.#trial = false;
    this.#since = this.#weak = this.#clear = 0;
  }
}

/** Compare counts over this many reports, so one late packet doesn't look like a loss. */
const HEARD_WINDOW = 4;

/** The share of sound that got lost between the first and last of these running totals. */
export function lossBetween(counts: readonly { sent: number; heard: number }[]): number {
  const [first, last] = [counts[0], counts.at(-1)];
  if (!first || !last || counts.length < 3) return 0;
  const sent = last.sent - first.sent;
  return sent > 0 ? Math.min(1, Math.max(0, 1 - (last.heard - first.heard) / sent)) : 0;
}

/** Reads one sample per call from a live connection. */
export class SignalMeter {
  #connection: RTCPeerConnection;
  #bestTrip = Infinity;
  #counts: { sent: number; heard: number }[] = [];
  #heardAt: number | undefined;

  constructor(connection: RTCPeerConnection) {
    this.#connection = connection;
  }

  async sample(): Promise<Sample> {
    let kbps: number | undefined;
    let loss = lossBetween(this.#counts);
    let trip = 0;
    for (const stat of (await this.#connection.getStats()).values()) {
      // A struggling pair isn't always "succeeded", and that's when its numbers matter most.
      if (stat.type === "candidate-pair" && stat.nominated) {
        if (stat.availableOutgoingBitrate) kbps = stat.availableOutgoingBitrate / 1000;
        trip = Math.max(trip, stat.currentRoundTripTime ?? 0);
      }
      if (stat.type === "remote-inbound-rtp") loss = Math.max(loss, stat.fractionLost ?? 0);
    }
    if (trip) this.#bestTrip = Math.min(this.#bestTrip, trip);
    const silence = this.#heardAt === undefined ? 0 : (performance.now() - this.#heardAt) / 1000;
    return { kbps, loss, queue: trip ? trip - this.#bestTrip : 0, silence };
  }

  /** How many packets of sound we have received so far. The other side needs this number: see `heard`. */
  async received(): Promise<number> {
    for (const stat of (await this.#connection.getStats()).values())
      if (stat.type === "inbound-rtp" && stat.kind === "audio") return stat.packetsReceived ?? 0;
    return 0;
  }

  /**
   * Takes the other side's `received` count. WebRTC's own loss figure can't be trusted when almost nothing arrives:
   * it only counts gaps between packets that made it.
   */
  async heard(count: number): Promise<void> {
    this.#heardAt = performance.now();
    for (const stat of (await this.#connection.getStats()).values()) {
      if (stat.type !== "outbound-rtp" || stat.kind !== "audio") continue;
      this.#counts.push({ sent: stat.packetsSent ?? 0, heard: count });
      if (this.#counts.length > HEARD_WINDOW) this.#counts.shift();
    }
  }

  /** Forget what was measured at another level. */
  reset(): void {
    this.#counts = [];
  }
}

/** Pauses or resumes media without renegotiating, so it works on a connection that barely does. */
export async function applySignal(connection: RTCPeerConnection, signal: Signal): Promise<void> {
  const active = { video: signal === "full", audio: signal !== "text" };
  await Promise.all(
    connection.getSenders().map((sender) => {
      const parameters = sender.getParameters();
      if (!sender.track || !parameters.encodings?.length) return;
      const kind = sender.track.kind as "audio" | "video";
      const pausing = kind === "video" && !active.video && parameters.encodings[0]!.active;
      for (const encoding of parameters.encodings) encoding.active = active[kind];
      return sender.setParameters(parameters).then(() => (pausing ? dropResends(sender) : undefined));
    }),
  );
}

/**
 * Paused video keeps answering requests for lost packets, which can fill a weak connection for half a minute. Another
 * codec makes the browser start over and forget them. Browsers that can't switch just take longer to recover.
 */
async function dropResends(sender: RTCRtpSender): Promise<void> {
  const parameters = sender.getParameters();
  const usable = parameters.codecs.filter(({ mimeType }) => /\/(VP8|VP9|H264)$/i.test(mimeType));
  const current = parameters.encodings[0]?.codec ?? parameters.codecs[0];
  const other = usable.find(({ mimeType }) => mimeType !== current?.mimeType);
  if (!other) return;
  for (const encoding of parameters.encodings) encoding.codec = other;
  await sender.setParameters(parameters).catch(() => {});
}
