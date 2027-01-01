import { describe, expect, it } from "vitest";

import {
  firstPart,
  hasFileLinks,
  headerDetails,
  nameFromPath,
  readable,
  textAndLinks,
} from "./githubFile";

const URL = "https://github.com/studio/guide/blob/main/docs/a%20b/file.md";
const ANN = "https://github.com/studio/guide/blob/main/people/ann-lee%20(1).md";
const LINKS = { canOpen: true, urls: new Map([["people/ann-lee", ANN]]) };
const NO_LINKS = { canOpen: false, urls: new Map<string, string>() };

describe("headerDetails", () => {
  it("puts each name on a line", () => {
    expect(
      headerDetails(
        [
          'title: "A title"',
          'subject: "A: b"',
          "tags: [one, 'two']",
          "owner: [[people/ann-lee]]",
          "related: [[[a]], [[b]]]",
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
      { name: "owner", value: "[[people/ann-lee]]" },
      { name: "related", value: "[[a]], [[b]]" },
      { name: "people", value: "Ann, Bo" },
      { name: "source_uri", value: "https://example.com/a" },
      { name: "about", value: "First line, second line" },
    ]);
    expect(headerDetails("")).toEqual([]);
  });
});

describe("readable", () => {
  it("sends links and pictures in the repository to GitHub", () => {
    const show = (text: string) => readable(text, "", URL, LINKS);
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
    expect(readable("[x](javascript:alert)", "", URL, LINKS)).toBe("x");
    expect(readable("[x](data:text/html,hi)", "", URL, LINKS)).toBe("x");
  });

  it("is quick with a text made to be slow", () => {
    const start = performance.now();
    for (const text of [
      "[".repeat(100_000),
      "[a](".repeat(25_000),
      `[a](b${" ".repeat(100_000)}`,
      `# a${" ".repeat(100_000)}b`,
      "<!--".repeat(25_000),
      "[[".repeat(50_000),
      "[[a]](".repeat(20_000),
      "`a".repeat(50_000),
    ])
      readable(text, "A", URL, LINKS);
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it("gives [[links]] a name, and an address if there is a file", () => {
    const show = (text: string) => readable(text, "", URL, LINKS);
    const url = ANN.replace("(1)", "%281%29");
    expect(show("With [[people/ann-lee]].")).toBe(`With [Ann Lee](${url}).`);
    expect(show("[[people/ann-lee|her]]")).toBe(`[her](${url})`);
    expect(show("| [[people/ann-lee\\|her]] |")).toBe(`| [her](${url}) |`);
    expect(show("[[people/ann-lee#What's new?]]")).toBe(
      `[Ann Lee](${url}#whats-new)`,
    );
    expect(show("[[people/gone]], [[wm:a_b]], [[#Part]]")).toBe(
      "Gone, wm:a\\_b, Part",
    );
    for (const same of ["`[[people/ann-lee]]`", "[[1]](https://example.com)"])
      expect(show(same)).toBe(same);
  });

  it("makes no links to what someone can't open", () => {
    const show = (text: string) => readable(text, "", URL, NO_LINKS);
    expect(show("[[people/ann-lee]] and [x](../c.md)")).toBe("Ann Lee and x");
    for (const same of [
      "[x](https://example.com/a)",
      "[x](mailto:a@example.com)",
    ])
      expect(show(same)).toBe(same);
  });

  it("leaves out notes, and the title it is shown under", () => {
    expect(readable("\n# A #\n\nText <!-- a\nb -->here", "A", URL, LINKS)).toBe(
      "Text here",
    );
    expect(readable("# A\n\nText", "B", URL, LINKS)).toBe("# A\n\nText");
  });
});

describe("nameFromPath", () => {
  it("reads like a name", () => {
    for (const [path, name] of [
      ["people/ann-lee", "Ann Lee"],
      ["ann_lee.md", "Ann Lee"],
      ["a/how-to-ship-the-API", "How to Ship the API"],
      ["meetings/2026-06-18-first-plan", "First Plan (2026-06-18)"],
      ["daily/2026-06-18", "2026-06-18"],
      ["Ann Lee", "Ann Lee"],
      ["wm:12-ab", "wm:12-ab"],
      ["people/<name>", "<name>"],
    ] as const)
      expect(nameFromPath(path)).toBe(name);
  });
});

describe("textAndLinks", () => {
  it("splits a line", () => {
    expect(textAndLinks("By [[people/ann-lee]], [[bo]]", LINKS)).toEqual([
      { text: "By " },
      { text: "Ann Lee", url: ANN.replace("(1)", "%281%29") },
      { text: ", " },
      { text: "Bo", url: undefined },
    ]);
  });
});

describe("hasFileLinks", () => {
  it("only counts links into the repository", () => {
    for (const text of ["[[a]]", "[x](b.md)", "[x](/b)"])
      expect(hasFileLinks(text)).toBe(true);
    for (const text of ["a", "[x](https://a.b)", "[x](mailto:a@b.c)", "[x]()"])
      expect(hasFileLinks(text)).toBe(false);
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
