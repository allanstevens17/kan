import { describe, expect, it } from "vitest";

import { boardGradients, boardSolidColours } from "@kan/shared/constants";

import {
  backgroundStyle,
  isSameBackground,
  photoUrl,
  photoWidthFor,
} from "./boardBackground";

const photo = {
  type: "photo" as const,
  photoId: "abc",
  url: "https://images.unsplash.com/photo-1?ixid=x",
  authorName: "A",
  authorUsername: "a",
};

describe("photoUrl", () => {
  it("asks for a width and keeps the parameters Unsplash sent", () => {
    const url = new URL(photoUrl(photo.url, 1920));
    expect(url.searchParams.get("w")).toBe("1920");
    expect(url.searchParams.get("ixid")).toBe("x");
  });
});

describe("photoWidthFor", () => {
  it("covers sharp screens without going past the largest width", () => {
    expect(photoWidthFor(390, 3)).toBe(1280);
    expect(photoWidthFor(1440, 1)).toBe(1920);
    expect(photoWidthFor(1440, 2)).toBe(2560);
    expect(photoWidthFor(3840, 2)).toBe(2560);
  });
});

describe("backgroundStyle", () => {
  it("draws every gradient and colour", () => {
    for (const key of boardGradients)
      expect(
        backgroundStyle({ type: "gradient", key }, 1280).backgroundImage,
      ).toContain("data:image/svg+xml");
    for (const key of boardSolidColours)
      expect(
        backgroundStyle({ type: "colour", key }, 1280).backgroundColor,
      ).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("falls back to a dark colour when an upload has no address", () => {
    const style = backgroundStyle(
      { type: "upload", imagePublicId: "i", url: null },
      1280,
    );
    expect(style.backgroundImage).toBeUndefined();
    expect(style.backgroundColor).toBeTruthy();
  });

  it("escapes characters that would end the CSS url", () => {
    const style = backgroundStyle(
      { type: "upload", imagePublicId: "i", url: 'https://x/a")b' },
      1280,
    );
    expect(style.backgroundImage).toBe('url("https://x/a\\")b")');
  });
});

describe("isSameBackground", () => {
  it("compares uploads by image, not by their changing signed address", () => {
    const upload = { type: "upload" as const, imagePublicId: "i", url: "1" };
    expect(isSameBackground(upload, { ...upload, url: "2" })).toBe(true);
  });

  it("tells a gradient from a colour and handles no background", () => {
    expect(
      isSameBackground(
        { type: "gradient", key: "ocean" },
        { type: "colour", key: "blue" },
      ),
    ).toBe(false);
    expect(isSameBackground(null, photo)).toBe(false);
    expect(isSameBackground(photo, photo)).toBe(true);
  });
});
