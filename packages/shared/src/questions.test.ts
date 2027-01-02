import { describe, expect, it } from "vitest";

import {
  canSendBackFor,
  questionBlock,
  questionIdsIn,
  withoutQuestions,
  withQuestion,
} from "./questions";

const one = "abcdefghijk1";
const two = "abcdefghijk2";

describe("questions in a page's markdown", () => {
  it("finds them once each, and nothing that only looks like one", () => {
    const page = [
      "# Plan",
      questionBlock(one),
      "```js\nquestion\n```",
      "```question\nnot an id\n```",
      questionBlock(two),
      questionBlock(one),
    ].join("\n\n");
    expect(questionIdsIn(page)).toEqual([one, two]);
    expect(questionIdsIn(questionBlock(one).replace(/\n/g, "\r\n"))).toEqual([
      one,
    ]);
  });

  it("takes them out and leaves the rest as it was", () => {
    expect(withoutQuestions(`One\n\n${questionBlock(one)}\n\nTwo`)).toBe(
      "One\n\nTwo",
    );
    expect(withoutQuestions("One\n\n\n\nTwo\n")).toBe("One\n\n\n\nTwo\n");
  });

  it("puts one at the end, or on an empty page", () => {
    expect(withQuestion("One\n", one)).toBe(`One\n\n${questionBlock(one)}`);
    expect(withQuestion("", one)).toBe(questionBlock(one));
  });

  it("puts one right under a heading", () => {
    expect(withQuestion("# Plan\nText\n\nMore", one, "Plan")).toBe(
      `# Plan\n\n${questionBlock(one)}\n\nText\n\nMore`,
    );
  });

  it("puts one after the whole paragraph, table or piece of code", () => {
    const table = "| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |";
    expect(withQuestion(`${table}\n\nEnd`, one, "| 1 |")).toBe(
      `${table}\n\n${questionBlock(one)}\n\nEnd`,
    );
    const code = "```\na\n\nb\n```";
    expect(withQuestion(`${code}\n\nEnd`, one, "a")).toBe(
      `${code}\n\n${questionBlock(one)}\n\nEnd`,
    );
  });

  it("finds words whatever they are marked up as, or says it can't", () => {
    expect(withQuestion("Pay **$28** each", one, "Pay $28 each")).toContain(
      one,
    );
    expect(withQuestion("One", one, "Two")).toBeNull();
  });

  it("goes after a question that is already there", () => {
    const first = withQuestion("# Plan\n\nText", one, "Text") ?? "";
    expect(questionIdsIn(withQuestion(first, two) ?? "")).toEqual([one, two]);
  });
});

it("never lets an agent be told to approve something itself", () => {
  expect(canSendBackFor("approve", "you_decide")).toBe(false);
  expect(canSendBackFor("do", "you_decide")).toBe(false);
  expect(canSendBackFor("choose", "you_decide")).toBe(true);
  expect(canSendBackFor("choose", "stuck")).toBe(false);
});
