import { describe, expect, it } from "vitest";

import { firstPart, headerDetails, readable } from "./githubFile";

const URL = "https://github.com/studio/guide/blob/main/docs/a%20b/file.md";

describe("headerDetails", () => {
  it("puts each name on a line", () => {
    expect(
      headerDetails(
        [
          'title: "A title"',
          'subject: "A: b"',
          "tags: [one, 'two']",
          "people:",
          "  - Ann",
          "  - Bo",
          "empty:",
          "# a note",
          "source_uri: https://example.com/a",
          "about: >",
          "  First line",
          "  second line",
        ].join("\n"),
      ),
    ).toEqual([
      { name: "subject", value: "A: b" },
      { name: "tags", value: "one, two" },
      { name: "people", value: "Ann, Bo" },
      { name: "source_uri", value: "https://example.com/a" },
      { name: "about", value: "First line, second line" },
    ]);
    expect(headerDetails("")).toEqual([]);
  });
});

describe("readable", () => {
  it("sends links and pictures in the repository to GitHub", () => {
    const show = (text: string) => readable(text, "", URL);
    expect(show("[x](../c.md#top)")).toBe(
      "[x](https://github.com/studio/guide/blob/main/docs/c.md#top)",
    );
    expect(show("[x](/c.md)")).toBe(
      "[x](https://github.com/studio/guide/blob/main/c.md)",
    );
    expect(show("[x](#part)")).toBe(`[x](${URL}#part)`);
    expect(show("![a plan](img/p.png)")).toBe(
      "[a plan](https://github.com/studio/guide/blob/main/docs/a%20b/img/p.png)",
    );
    for (const same of [
      "[x](https://example.com/a)",
      "![x](https://example.com/a.png)",
      "[x](mailto:a@example.com)",
      "```\n[x](../c.md) <!-- here -->\n```",
    ])
      expect(show(same)).toBe(same);
  });

  it("makes no link of anything that could run", () => {
    expect(readable("[x](javascript:alert)", "", URL)).toBe("x");
    expect(readable("[x](data:text/html,hi)", "", URL)).toBe("x");
  });

  it("is quick with a text made to be slow", () => {
    const start = performance.now();
    for (const text of [
      "[".repeat(100_000),
      "[a](".repeat(25_000),
      `[a](b${" ".repeat(100_000)}`,
      `# a${" ".repeat(100_000)}b`,
      "<!--".repeat(25_000),
    ])
      readable(text, "A", URL);
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it("leaves out notes, and the title it is shown under", () => {
    expect(readable("\n# A #\n\nText <!-- a\nb -->here", "A", URL)).toBe(
      "Text here",
    );
    expect(readable("# A\n\nText", "B", URL)).toBe("# A\n\nText");
  });
});

describe("firstPart", () => {
  it("ends where a paragraph does", () => {
    expect(firstPart("short", 10)).toBeNull();
    expect(firstPart("one two\n\nthree four five six seven", 14)).toBe(
      "one two",
    );
  });

  it("doesn't cut a block of code in two", () => {
    const text = `start\n\n\`\`\`\na\n\nb\n\nc\n\`\`\`\n\n${"end ".repeat(20)}`;
    expect(firstPart(text, 18)).toBe("start");
  });
});
