import { describe, expect, it } from "vitest";

import { isRestricted, splitHeader, titleOf } from "../file-header.js";

describe("splitHeader", () => {
  it("takes the header off", () => {
    expect(splitHeader("---\ntitle: A\n---\n\nText\n---\nMore")).toEqual({
      header: "title: A",
      body: "\nText\n---\nMore",
    });
    expect(splitHeader("\uFEFF---\r\ntitle: A\r\n---\r\nText")).toEqual({
      header: "title: A",
      body: "Text",
    });
    expect(splitHeader("---\n---\nText").body).toBe("Text");
  });

  it("leaves a text that only starts with a line alone", () => {
    for (const text of ["---\nHello there\n---\nText", "# A\n---\nb: c\n---\n"])
      expect(splitHeader(text)).toEqual({ header: "", body: text });
  });
});

describe("isRestricted", () => {
  const header = (lines: string) => `---\ntitle: A\n${lines}\n---\nText`;

  it.each([
    "restricted: true",
    "restricted: yes",
    "Restricted: TRUE",
    '"restricted": "true"',
    "restricted: true # until May",
    "restricted:",
    "restricted: board",
    "access:\n  restricted: true",
  ])("keeps back %j", (lines) => {
    expect(isRestricted(header(lines))).toBe(true);
    expect(isRestricted(header(lines).replace(/\n/g, "\r\n"))).toBe(true);
  });

  // What ends a header is a line of its own.
  it.each(["Wait...", "A ---", "A---", "..."])(
    "isn't ended early by a title like %j",
    (title) => {
      const text = `---\ntitle: ${title}\nrestricted: true\n---\nText`;
      expect(isRestricted(text)).toBe(true);
      expect(splitHeader(text).body).toBe("Text");
    },
  );

  it("keeps back a header with empty lines above it", () => {
    expect(isRestricted("\n \n---\nrestricted: true\n---\nText")).toBe(true);
  });

  it("keeps back a header that was never closed", () => {
    expect(isRestricted("---\nrestricted: true\n\nText")).toBe(true);
  });

  it.each(["restricted: false", "restricted: 'no'", "unrestricted: true"])(
    "shows %j",
    (lines) => {
      expect(isRestricted(header(lines))).toBe(false);
    },
  );

  it("only looks in the header", () => {
    expect(isRestricted("---\ntitle: A\n---\nrestricted: true")).toBe(false);
    expect(isRestricted("restricted: true")).toBe(false);
  });
});

it("is quick with a text made to be slow", () => {
  const start = performance.now();
  for (const text of [
    `# a${" ".repeat(900_000)}b`,
    "<!--".repeat(225_000),
    `---\n${"\n".repeat(900_000)}`,
    `---\n${`---${" ".repeat(50)}x\n`.repeat(16_000)}`,
    `---\ntitle${" ".repeat(900_000)}\n---\n`,
    `---\nrestricted${" ".repeat(900_000)}\n---\n`,
    `---\na: ${" #".repeat(450_000)}\n---\n`,
  ]) {
    isRestricted(text);
    const { header, body } = splitHeader(text);
    titleOf("a.md", header, body);
  }
  expect(performance.now() - start).toBeLessThan(3000);
});

describe("titleOf", () => {
  it("uses the title, the first heading or the name, in that order", () => {
    expect(titleOf("a/b.md", 'type: x\ntitle: "B: two"', "# C")).toBe("B: two");
    expect(titleOf("a/b.md", "", "<!-- hi -->\n\n# C #\ntext")).toBe("C");
    expect(titleOf("a/b.md", "title: >", "Text\n# C")).toBe("b");
    expect(titleOf("a/b.txt", "", "# C")).toBe("b.txt");
  });
});
