import { describe, expect, it } from "vitest";
import { LANGUAGES, preferredLanguage } from "../src/languages";

describe("languages", () => {
  it("has unique codes", () => {
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(LANGUAGES.length);
  });

  it.each([
    [["pt-BR", "en"], "pt"],
    [["nb-NO"], "no"],
    [["xx", "uk-UA"], "uk"],
    [["xx"], "en"],
    [[], "en"],
  ])("picks %j -> %s", (tags, code) => {
    expect(preferredLanguage(tags).code).toBe(code);
  });
});
