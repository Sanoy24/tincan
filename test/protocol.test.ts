import { describe, expect, it } from "vitest";
import { createLink, formatLink, parseLink } from "../src/call/link";
import { parseCaption, parseHello, parseSignal } from "../src/call/protocol";

describe("call links", () => {
  it("round-trips", () => {
    const link = createLink();
    expect(parseLink(formatLink(link))).toEqual(link);
  });

  it.each(["", "#", "#room", "#short.key", `#${"a".repeat(11)}.${"b".repeat(23)}`])("rejects %j", (hash) => {
    expect(parseLink(hash)).toBeUndefined();
  });
});

describe("messages from the other side", () => {
  it("only knows three signals", () => {
    expect(["full", "voice", "text"].map(parseSignal)).toEqual(["full", "voice", "text"]);
    expect(["none", 1, null, {}].map(parseSignal)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("accepts well-formed ones", () => {
    expect(parseHello({ lang: "es" })).toEqual({ lang: "es" });
    expect(parseCaption({ id: 3, text: "hola", final: true })).toEqual({ id: 3, text: "hola", final: true });
  });

  it.each([null, "es", {}, { lang: 1 }, { lang: "tlh" }, { lang: "__proto__" }])("rejects hello %j", (data) => {
    expect(parseHello(data)).toBeUndefined();
  });

  it.each([
    null,
    {},
    { id: "1", text: "x", final: true },
    { id: 1.5, text: "x", final: true },
    { id: 1, text: 2, final: true },
  ])("rejects caption %j", (data) => expect(parseCaption(data)).toBeUndefined());

  it("cuts oversized captions", () => {
    expect(parseCaption({ id: 1, text: "x".repeat(9_999), final: true })?.text).toHaveLength(2_000);
  });
});
