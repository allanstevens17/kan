import { describe, expect, it } from "vitest";

import {
  firstLevelHeading,
  wikiLinkParts,
  withoutMarkdownComments,
} from "./markdown";

describe("withoutMarkdownComments", () => {
  it("leaves them out, unless they never end", () => {
    expect(withoutMarkdownComments("a<!-- b\nc -->d<!---->e")).toBe("ade");
    expect(withoutMarkdownComments("a <!-- b --> c <!-- d")).toBe(
      "a  c <!-- d",
    );
  });
});

describe("firstLevelHeading", () => {
  it("is the text of the heading", () => {
    expect(firstLevelHeading("# A b")).toBe("A b");
    expect(firstLevelHeading("#\tA  ## \r")).toBe("A");
    expect(firstLevelHeading("# C#")).toBe("C#");
    for (const other of ["# #", "#", "#A", "## A", "A"])
      expect(firstLevelHeading(other)).toBeUndefined();
  });
});

describe("wikiLinkParts", () => {
  it("has the place, the heading and the words", () => {
    expect(wikiLinkParts("a/b")).toEqual({
      target: "a/b",
      heading: "",
      words: "",
    });
    expect(wikiLinkParts(" a # B c \\| d | e ")).toEqual({
      target: "a",
      heading: "B c",
      words: "d | e",
    });
  });
});

it("is quick with a text made to be slow", () => {
  const start = performance.now();
  withoutMarkdownComments("<!--".repeat(250_000));
  for (const filling of [" ", "#", " #"])
    firstLevelHeading(`# a${filling.repeat(500_000)}b`);
  expect(performance.now() - start).toBeLessThan(1000);
});
