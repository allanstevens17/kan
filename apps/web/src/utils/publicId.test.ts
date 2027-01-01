import { describe, expect, it } from "vitest";

import { isPublicId } from "./publicId";

describe("isPublicId", () => {
  it("takes what the app hands out", () => {
    expect(isPublicId("ab12cd34ef56")).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    "short",
    "../boards/ab",
    "ab12cd34ef5?",
    'a"]b12cd34ef',
  ])("refuses %s", (value) => {
    expect(isPublicId(value)).toBe(false);
  });
});
