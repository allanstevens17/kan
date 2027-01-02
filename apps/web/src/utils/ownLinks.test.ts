import { describe, expect, it, vi } from "vitest";

import { ownPath, pathFrom } from "./ownLinks";

vi.mock("@kan/shared/env", () => ({ env: () => undefined }));

const own = [
  "https://kan.example.com",
  "https://second.example.com",
  "kan://",
  "",
];

describe("ownPath", () => {
  it("gives where a link leads on this site, on any of its addresses", () => {
    expect(ownPath("https://kan.example.com/boards/b1?view=p1#a", own)).toBe(
      "/boards/b1?view=p1#a",
    );
    expect(ownPath("https://second.example.com/cards/c1", own)).toBe(
      "/cards/c1",
    );
  });

  it.each([
    "https://example.com/cards/c1",
    "https://kan.example.com.evil.example/cards/c1",
    "http://kan.example.com/cards/c1",
    "https://kan.example.com/api/v1/files/f1",
    "mailto:someone@kan.example.com",
    "javascript:alert(1)",
    "not a link",
  ])("leaves %s to the browser", (href) => {
    expect(ownPath(href, own)).toBeNull();
  });
});

describe("pathFrom", () => {
  const card = "/cards/card12345678";
  const page = "/boards/board1234567?view=page12345678";

  it("opens a card over the board or page it was clicked on", () => {
    expect(pathFrom(card, "/boards/[...boardId]", page)).toBe(
      `${page}&card=card12345678`,
    );
  });

  it("opens it on its own page from anywhere else", () => {
    expect(pathFrom(card, "/cards/[cardId]", "/cards/other1234567")).toBe(card);
  });

  it("goes to any other page as it is", () => {
    expect(pathFrom(page, "/boards/[...boardId]", "/boards/b1")).toBe(page);
  });
});
