import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadBackground, loadsBackground } from "./loadBackground";

const upload = (name: string) => ({
  type: "upload" as const,
  imagePublicId: name,
  url: `https://files.test/${name}.jpg`,
});

let requested: string[];
let fails: boolean;

beforeEach(() => {
  requested = [];
  fails = false;
  vi.useFakeTimers();
  vi.stubGlobal("window", { innerWidth: 1440, devicePixelRatio: 1 });
  vi.stubGlobal(
    "Image",
    class {
      set src(url: string) {
        requested.push(url);
      }
      decode = () => (fails ? Promise.reject(new Error()) : Promise.resolve());
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("loadBackground", () => {
  it("asks for an image once, at the width the board will use", async () => {
    await loadBackground(upload("once"));
    await loadBackground(upload("once"));
    await loadBackground({
      type: "photo",
      photoId: "p",
      url: "https://images.test/p",
      authorName: "A",
      authorUsername: "a",
    });
    expect(requested).toHaveLength(2);
    expect(requested[1]).toContain("w=1920");
  });

  it("settles when an image fails, and tries it again", async () => {
    fails = true;
    await loadBackground(upload("broken"));
    await loadBackground(upload("broken"));
    expect(requested).toHaveLength(2);
  });

  it("has nothing to load for a colour, or an upload without a link", async () => {
    await loadBackground(null);
    await loadBackground({ type: "gradient", key: "ocean" });
    await loadBackground({ ...upload("none"), url: null });
    expect(requested).toEqual([]);
  });
});

describe("loadsBackground", () => {
  it("loads the board pointed at, not those passed on the way", () => {
    const passed = loadsBackground(upload("passed"));
    passed.onPointerEnter();
    vi.advanceTimersByTime(20);
    passed.onPointerLeave();
    loadsBackground(upload("meant")).onPointerEnter();
    vi.advanceTimersByTime(60);
    expect(requested).toEqual(["https://files.test/meant.jpg"]);
  });
});
