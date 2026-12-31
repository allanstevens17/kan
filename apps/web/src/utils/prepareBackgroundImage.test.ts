import { describe, expect, it } from "vitest";

import { fitWithin } from "./prepareBackgroundImage";

describe("fitWithin", () => {
  it("shrinks large images and keeps their shape", () => {
    expect(fitWithin(5120, 2880, 2560)).toEqual({ width: 2560, height: 1440 });
    expect(fitWithin(3000, 6000, 2560)).toEqual({ width: 1280, height: 2560 });
  });

  it("never enlarges a small image", () => {
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });
});
