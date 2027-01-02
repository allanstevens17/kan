import { describe, expect, it } from "vitest";

import {
  embedOf,
  forCopy,
  forVisitors,
  parseWidget,
  widgetBlock,
  widgetFilesIn,
  widgetProblems,
  widgetsIn,
  withoutWidgets,
  withTheirWidgets,
  withWidgetChange,
} from "./widgets";

const callout = { type: "callout", text: "Hi" };
const numbers = {
  type: "numbers",
  name: "week",
  items: [{ label: "Sales", value: 12 }],
};
const cards = { type: "cards", board: "abcdefghijk1" };
const picture = { type: "pictures", items: [{ file: "abcdefghijk2" }] };
const problem = (value: unknown) => parseWidget(JSON.stringify(value)).problem;

describe("a widget", () => {
  it.each([
    ["numbers", numbers],
    [
      "a chart with a gap",
      {
        type: "chart",
        kind: "line",
        labels: ["a", "b"],
        series: [{ label: "x", values: [1, null] }],
      },
    ],
    ["a row", { row: [callout, cards] }],
    ["a picture", picture],
    ["html with any data", { type: "html", html: "<p>", data: { a: [1] } }],
  ])("can be %s", (_what, value) => {
    expect(problem(value)).toBeUndefined();
  });

  it.each<[string, unknown, RegExp]>([
    [
      "an unknown type",
      { type: "gauge" },
      /no widget of type "gauge".*numbers, chart/,
    ],
    ["no type", { title: "x" }, /Say which "type"/],
    ["a misspelled part", { ...callout, colour: "red" }, /colour/],
    [
      "values that don't match the labels",
      {
        type: "chart",
        kind: "bar",
        labels: ["a", "b"],
        series: [{ label: "x", values: [1] }],
      },
      /series\.0\.values: There are 2 labels but 1 values/,
    ],
    [
      "an address that isn't https",
      { type: "embed", url: "javascript:alert(1)" },
      /url: .*https/,
    ],
    [
      "both a file and an address",
      { type: "video", file: "abcdefghijk1", url: "https://a.co/v.mp4" },
      /either file or url/,
    ],
    [
      "a row in a row",
      { row: [{ row: [callout, callout] }, callout] },
      /row\.0/,
    ],
    [
      "comparing three pictures",
      {
        type: "pictures",
        show: "compare",
        items: [1, 2, 3].map(() => ({ url: "https://a.co/a.png" })),
      },
      /exactly two/,
    ],
  ])("can't have %s", (_what, value, expected) => {
    expect(problem(value)).toMatch(expected);
  });

  it("says when it isn't JSON", () => {
    expect(parseWidget("{type: 1}").problem).toMatch(/^It isn't JSON/);
  });
});

const page = (...blocks: unknown[]) =>
  ["# Week", ...blocks.map(widgetBlock), "The end"].join("\n\n");

describe("widgets on a page", () => {
  it("finds them, in rows too, and their files", () => {
    const text = page(numbers, { row: [callout, picture] });
    expect(widgetsIn(text).map(({ type }) => type)).toEqual([
      "numbers",
      "callout",
      "pictures",
    ]);
    expect(widgetFilesIn(text)).toEqual(["abcdefghijk2"]);
    expect(withoutWidgets(text)).toBe("# Week\n\nThe end");
  });

  it("lists what is new and wrong", () => {
    const broken = page({ type: "gauge" });
    expect(widgetProblems(broken)).toHaveLength(1);
    expect(widgetProblems(broken, broken)).toEqual([]);
    expect(widgetProblems(page(numbers, numbers)).join()).toMatch(
      /Widget 2: another one on the page is called "week"/,
    );
  });

  it("leaves out what visitors can't see, and files when copied", () => {
    const text = page(cards, { row: [callout, cards, numbers] }, picture);
    expect(widgetsIn(forVisitors(text)).map(({ type }) => type)).toEqual([
      "callout",
      "numbers",
    ]);
    expect(widgetsIn(forCopy(text)).map(({ type }) => type)).toEqual([
      "cards",
      "callout",
      "cards",
      "numbers",
    ]);
    expect(forCopy(page(numbers))).toBe(page(numbers));
  });
});

describe("a widget in another kind of block", () => {
  const source = JSON.stringify(cards);
  const odd = [
    `\`\`\`\`widget\n${source}\n\`\`\`\``,
    `~~~widget\n${source}\n~~~`,
    `\`\`\` widget\n${source}\n\`\`\``,
    `\`\`\`widget x\n${source}\n\`\`\``,
    `> \`\`\`widget\n> ${source}\n> \`\`\``,
    `- a\n    - \`\`\`widget\n      ${source}\n      \`\`\``,
    `\`\`\`widget\n${source}`,
  ];
  it.each(odd)("is refused, and kept from visitors: %s", (block) => {
    const page = `One\n\n${block}`;
    expect(widgetProblems(page)).toHaveLength(1);
    expect(widgetProblems(page, page)).toEqual([]);
    expect(forVisitors(page)).not.toContain(cards.board);
    expect(forVisitors(page)).toContain("One");
  });

  it("isn't every word that starts with it", () => {
    const page = "```widgets\na\n```\n\nA widget, and `widget`.";
    expect(widgetProblems(page)).toEqual([]);
    expect(forVisitors(page)).toBe(page);
  });

  it("is looked for quickly", () => {
    const start = Date.now();
    forVisitors(`${" ".repeat(100_000)}x\n${"- ".repeat(50_000)}\n`.repeat(3));
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

describe("writing while an agent brings widgets up to date", () => {
  const [one, two, other] = [
    { ...numbers, items: [{ label: "Sales", value: 1 }] },
    { ...numbers, items: [{ label: "Sales", value: 2 }] },
    callout,
  ].map(widgetBlock);
  const base = `A\n\n${one}\n\n${other}\n\nB`;
  const theirs = base.replace(one ?? "", two ?? "");

  it("keeps both", () => {
    expect(withTheirWidgets(base, theirs, `New\n\n${base} and more`)).toBe(
      `New\n\n${theirs} and more`,
    );
  });

  it("asks when the text or the same widget changed too", () => {
    expect(withTheirWidgets(base, `${theirs}!`, base)).toBeNull();
    expect(
      withTheirWidgets(base, theirs, base.replace('"value":1', '"value":3')),
    ).toBeNull();
    expect(
      withTheirWidgets(base, theirs, base.replace(one ?? "", "")),
    ).toBeNull();
  });
});

describe("changing one widget", () => {
  const text = page(callout, { row: [callout, { ...numbers, note: "Old" }] });

  it("changes only what is given and leaves the rest of the page", () => {
    const items = [{ label: "Sales", value: 15 }];
    const changed = withWidgetChange(text, "week", { items, note: null });
    expect(changed?.problem).toBeUndefined();
    expect(widgetsIn(changed?.markdown ?? "")).toEqual([
      callout,
      callout,
      { ...numbers, items },
    ]);
    expect(changed?.markdown.startsWith("# Week\n\n")).toBe(true);
    expect(changed?.markdown.endsWith("\n\nThe end")).toBe(true);
  });

  it("says what is wrong, and when there is none of that name", () => {
    expect(withWidgetChange(text, "week", { items: [] })?.problem).toMatch(
      /items/,
    );
    expect(withWidgetChange(text, "month", {})).toBeNull();
  });
});

describe("an address to show", () => {
  it.each(["https:/invite/abc", "https:invite", "https:\\\\a.b", "http://a.b"])(
    "has to be a whole one: %s",
    (url) => expect(problem({ type: "embed", url })).toBeDefined(),
  );

  it.each([
    [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    ],
    [
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    ],
    [
      "https://vimeo.com/123456/abcdef",
      "https://player.vimeo.com/video/123456?dnt=1&h=abcdef",
    ],
    ["https://www.loom.com/share/abc123", "https://www.loom.com/embed/abc123"],
    [
      "https://docs.google.com/spreadsheets/d/a-B_1/edit#gid=0",
      "https://docs.google.com/spreadsheets/d/a-B_1/preview",
    ],
    [
      "https://www.figma.com/design/KEY/Name?node-id=1-2",
      "https://embed.figma.com/design/KEY/Name?node-id=1-2&embed-host=kan",
    ],
    [
      "https://evil.example/https://youtu.be/dQw4w9WgXcQ",
      "https://evil.example/https://youtu.be/dQw4w9WgXcQ",
    ],
  ])("%s", (url, src) => {
    expect(embedOf(url).src).toBe(src);
  });
});
