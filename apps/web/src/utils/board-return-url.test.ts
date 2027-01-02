import { describe, expect, it } from "vitest";

import {
  boardUrlWithCard,
  boardUrlWithoutCard,
  getBoardReturnUrl,
} from "./board-return-url";

describe("getBoardReturnUrl", () => {
  const boardUrl = "/boards/board123456";

  it("preserves the board query", () => {
    expect(
      getBoardReturnUrl(
        "/boards/board123456?members=member123456&labels=label123456",
        boardUrl,
      ),
    ).toBe("/boards/board123456?members=member123456&labels=label123456");
  });

  it("supports template boards", () => {
    expect(
      getBoardReturnUrl(
        "/templates/board123456?members=member123456",
        "/templates/board123456",
      ),
    ).toBe("/templates/board123456?members=member123456");
  });

  it("goes back to a For you area, but only one that is known", () => {
    const area = "/boards/area12345678";
    const from = `${area}?kinds=card`;
    expect(getBoardReturnUrl(from, boardUrl, [area])).toBe(from);
    expect(getBoardReturnUrl(from, boardUrl, [])).toBe(boardUrl);
    expect(getBoardReturnUrl(`//evil.example${area}`, boardUrl, [area])).toBe(
      boardUrl,
    );
  });

  it.each([
    undefined,
    ["/boards/board123456?members=member123456"],
    "https://example.com/boards/board123456?members=member123456",
    "//example.com/boards/board123456?members=member123456",
    "//localhost/boards/board123456?members=member123456",
    "/boards/anotherboard?members=member123456",
    "/boards/board123456/another-path?members=member123456",
    "/templates/board123456?members=member123456",
  ])("falls back for an unrelated or invalid return URL: %s", (returnUrl) => {
    expect(getBoardReturnUrl(returnUrl, boardUrl)).toBe(boardUrl);
  });
});

describe("the card open beside a board", () => {
  const filtered = "/boards/board123456?members=member123456";

  it("keeps the board's own query", () => {
    expect(boardUrlWithCard("/boards/board123456", "card12345678")).toBe(
      "/boards/board123456?card=card12345678",
    );
    expect(boardUrlWithCard(filtered, "card12345678")).toBe(
      `${filtered}&card=card12345678`,
    );
  });

  it("holds one card at a time", () => {
    expect(
      boardUrlWithCard("/boards/board123456?card=card12345678", "other1234567"),
    ).toBe("/boards/board123456?card=other1234567");
  });

  it("goes back to the address without it", () => {
    expect(
      boardUrlWithoutCard(boardUrlWithCard(filtered, "card12345678")),
    ).toBe(filtered);
    expect(boardUrlWithoutCard("/boards/board123456")).toBe(
      "/boards/board123456",
    );
  });
});
