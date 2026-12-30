import { describe, expect, it } from "vitest";
import { SignalJudge, lossBetween, type Sample, type Signal } from "../src/call/signal";

const GOOD: Sample = { kbps: 2_000, loss: 0, queue: 0 };
const NO_VIDEO: Sample = { kbps: 80, loss: 0.02, queue: 0.05 };
const NO_SOUND: Sample = { kbps: 30, loss: 0.5, queue: 0.8 };

function run(judge: SignalJudge, sample: Sample, seconds: number): Signal {
  for (let i = 0; i < seconds; i++) judge.update(sample);
  return judge.signal;
}

/** Seconds until the judge reaches a signal. */
function until(judge: SignalJudge, signal: Signal, sample: Sample): number {
  for (let i = 1; i < 500; i++) if (judge.update(sample) === signal) return i;
  return Infinity;
}

describe("lossBetween", () => {
  const counts = (...pairs: [sent: number, heard: number][]) => pairs.map(([sent, heard]) => ({ sent, heard }));

  it("compares what was sent with what arrived", () => {
    expect(lossBetween(counts([100, 90], [150, 140], [200, 190]))).toBe(0);
    expect(lossBetween(counts([100, 90], [150, 115], [200, 140]))).toBe(0.5);
    expect(lossBetween(counts([100, 90], [150, 90], [200, 90]))).toBe(1);
  });

  it("waits for enough reports and survives odd ones", () => {
    expect(lossBetween(counts([100, 90], [150, 90]))).toBe(0);
    expect(lossBetween(counts([100, 90], [100, 90], [100, 95]))).toBe(0);
    expect(lossBetween(counts([100, 0], [150, 500], [200, 900]))).toBe(0);
  });
});

describe("SignalJudge", () => {
  it("leaves a good call alone", () => {
    expect(run(new SignalJudge(), GOOD, 600)).toBe("full");
  });

  it("ignores a short hiccup", () => {
    const judge = new SignalJudge();
    run(judge, GOOD, 10);
    run(judge, NO_SOUND, 3);
    expect(run(judge, GOOD, 10)).toBe("full");
  });

  it("drops only video when sound still fits", () => {
    const judge = new SignalJudge();
    expect(until(judge, "voice", NO_VIDEO)).toBeLessThan(10);
    expect(run(judge, { ...NO_VIDEO, queue: 0.3 }, 60)).toBe("voice");
  });

  it("falls back to text when sound breaks up too", () => {
    const judge = new SignalJudge();
    expect(until(judge, "voice", NO_SOUND)).toBeLessThan(10);
    expect(until(judge, "text", NO_SOUND)).toBeLessThan(10);
  });

  it("goes straight to text when reports stop coming", () => {
    const judge = new SignalJudge();
    run(judge, { ...GOOD, silence: 1 }, 60);
    expect(judge.signal).toBe("full");
    expect(judge.update({ ...GOOD, silence: 6 })).toBe("text");
  });

  it("does not hold old silence against a fresh attempt", () => {
    const judge = new SignalJudge();
    run(judge, GOOD, 10);
    judge.update({ ...GOOD, silence: 6 });
    until(judge, "voice", GOOD);
    expect(run(judge, { ...GOOD, silence: 60 }, 5)).toBe("voice");
  });

  it("climbs back one step at a time", () => {
    const judge = new SignalJudge();
    until(judge, "text", NO_SOUND);
    expect(until(judge, "voice", GOOD)).toBeLessThan(20);
    expect(until(judge, "full", GOOD)).toBeLessThan(20);
    expect(run(judge, GOOD, 60)).toBe("full");
  });

  it("gives the bandwidth estimate time to climb after video returns", () => {
    const judge = new SignalJudge();
    until(judge, "voice", NO_VIDEO);
    until(judge, "full", GOOD);
    run(judge, { ...GOOD, kbps: 60 }, 8);
    expect(run(judge, GOOD, 30)).toBe("full");
  });

  it("waits longer after each failed attempt", () => {
    const judge = new SignalJudge();
    until(judge, "voice", NO_VIDEO);
    const waits = [1, 2, 3].map(() => {
      const wait = until(judge, "full", { ...NO_VIDEO, queue: 0 });
      until(judge, "voice", { ...NO_VIDEO, loss: 0.4 });
      return wait;
    });
    expect(waits[1]).toBeGreaterThan(waits[0]!);
    expect(waits[2]).toBeGreaterThan(waits[1]!);
  });
});
