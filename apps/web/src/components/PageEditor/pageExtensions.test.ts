// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { pageExtensions, pageMarkdown } from "./pageExtensions";
import { changeWidget } from "./widgetNode";

const open = (content: unknown) =>
  new Editor({
    element: document.createElement("div"),
    extensions: pageExtensions(),
    content: content as string,
  });

const reopened = (markdown: string) => pageMarkdown(open(markdown));

describe("a page kept as markdown", () => {
  it.each([
    [
      "headings and text",
      "# One\n\nSome **bold**, *soft* and ~~old~~ text\n\n#### Four",
    ],
    ["lists", "- a\n- b\n  - c\n\n1. one\n2. two"],
    ["a checklist", "- [ ] open\n- [x] done"],
    [
      "a quote, a line and code",
      '> Said\n\n---\n\n```js\nif (a < b && "x|y") go();\n```',
    ],
    [
      "links",
      "[Kan](https://example.com/a_b?c=1) and <https://example.com/x*y*z>",
    ],
    ["a picture", "![A logo](https://example.com/logo.png)"],
    [
      "a table",
      "| Name | Link |\n| --- | --- |\n| Logo | [Open](https://example.com) |\n| Shop |  |",
    ],
    [
      "a table's alignment",
      "| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |",
    ],
    ["pipes in a table", "| a | b |\n| --- | --- |\n| x \\| y | `p\\|q` |"],
    ["new lines in a table", "| a |\n| --- |\n| one<br>**two** |"],
    ["an empty header", "|  |  |\n| --- | --- |\n| a | b |"],
    [
      "a question between text",
      "# Plan\n\n```question\nabcdefghijk1\n```\n\nMore\n\n```question\nabcdefghijk2\n```",
    ],
    [
      "widgets, in rows, broken and with any text in them",
      '# Week\n\n```widget\n{"row": [\n{"type":"callout","text":"*a* <b> \\\\n"},\n{"type":"callout","text":"b"}\n]}\n```\n\nMore\n\n```widget\n{oops\n```',
    ],
    ["code that only looks like a question", "```question\nwhat?\n```"],
    ["text in angle brackets", "Write to \\<name> or a < b"],
  ])("keeps %s", (_what, markdown) => {
    expect(reopened(markdown)).toBe(markdown);
  });

  it.each([
    [
      "<br>",
      "&lt;",
      "a | b",
      "* not a list",
      "# no heading",
      "\\|",
      "<https://x.co>",
    ],
  ])("keeps what was typed, whatever it looks like", (...typed) => {
    const paragraph = (text: string) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    });
    const cells = (type: string) => ({
      type: "tableRow",
      content: typed.map((text) => ({ type, content: [paragraph(text)] })),
    });
    const editor = open({
      type: "doc",
      content: [
        ...typed.map(paragraph),
        { type: "table", content: [cells("tableHeader"), cells("tableCell")] },
      ],
    });
    const again = open(pageMarkdown(editor));
    const texts: string[] = [];
    again.state.doc.descendants((node) => {
      if (node.type.name === "paragraph" && node.textContent)
        texts.push(node.textContent);
    });
    expect(texts).toEqual([...typed, ...typed, ...typed]);
  });

  it("makes a proper table of one with merged cells and no header", () => {
    const editor = open("");
    editor.commands.setContent({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  attrs: { colspan: 2 },
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "a" }],
                    },
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "b" }],
                    },
                  ],
                },
              ],
            },
            {
              type: "tableRow",
              content: ["c", "d"].map((text) => ({
                type: "tableCell",
                content: [
                  { type: "paragraph", content: [{ type: "text", text }] },
                ],
              })),
            },
          ],
        },
      ],
    });
    const markdown = pageMarkdown(editor);
    expect(markdown).toBe("| a<br>b |  |\n| --- | --- |\n| c | d |");
    expect(reopened(markdown)).toBe(markdown);
  });

  it("links whole addresses only, and nothing that runs code", () => {
    const html = open(
      "https://example.com README.md [x](javascript:alert(1)) <img src=x onerror=alert(1)>",
    ).getHTML();
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain("README.md");
    expect(html).not.toContain("<img");
  });

  it("holds a table and a rule in a pasted text", () => {
    const html = open("").storage as unknown as {
      markdown: { parser: { parse: (text: string) => string } };
    };
    expect(html.markdown.parser.parse("| a |\n| --- |\n| b |")).toContain(
      "<td>",
    );
  });

  it("keeps a question when deleting next to it", () => {
    const question = "```question\nabcdefghijk1\n```";
    const editor = open(`One\n\n${question}\n\nTwo`);
    const press = (key: string, at: number) => {
      editor.commands.setTextSelection(at);
      editor.commands.keyboardShortcut(key);
    };
    press("Backspace", 7); // the start of "Two"
    press("Delete", 4); // the end of "One"
    expect(pageMarkdown(editor)).toBe(`One\n\n${question}\n\nTwo`);

    editor.commands.deleteRange({ from: 7, to: 10 });
    press("Backspace", 7);
    expect(pageMarkdown(editor)).toBe(`One\n\n${question}`);
  });
});

describe("changing a widget", () => {
  const one = '```widget\n{"a":1}\n```';
  const two = '```widget\n{"a":2}\n```';

  it("changes the one that was opened, wherever it is by now", () => {
    const editor = open(one);
    editor.commands.setContent(`${two}\n\nNew\n\n${one}`);
    expect(changeWidget(editor, '{"a":1}', '{"a":3}')).toBe(true);
    expect(pageMarkdown(editor)).toBe(
      `${two}\n\nNew\n\n${one.replace("1", "3")}`,
    );
  });

  it("leaves the page alone when it isn't there as it was", () => {
    const editor = open(two);
    expect(changeWidget(editor, '{"a":1}', '{"a":3}')).toBe(false);
    expect(pageMarkdown(editor)).toBe(two);
  });
});
