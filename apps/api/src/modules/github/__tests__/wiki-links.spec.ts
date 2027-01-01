import { describe, expect, it } from "vitest";

import { findFiles, wikiTargets } from "../wiki-links.js";

describe("wikiTargets", () => {
  it("lists each place once", () => {
    expect(
      wikiTargets("[[a/b]] [[a/b|words]] [[c#part]] [[#here]] [[1]](x) [d](e)"),
    ).toEqual(["a/b", "c"]);
  });
});

describe("findFiles", () => {
  const PATHS = [
    "people/Ann-Lee.md",
    "docs/guide.md",
    "docs/plan.md",
    "old/plan.md",
    "docs/deep/only.txt",
  ];
  const find = (target: string, from = "README.md") =>
    findFiles([target], PATHS, from)[0]?.path;

  it("finds the file a place is about", () => {
    expect(find("people/ann-lee")).toBe("people/Ann-Lee.md");
    expect(find("/people/ann-lee.md")).toBe("people/Ann-Lee.md");
    // From the folder the file is in.
    expect(find("plan", "old/a.md")).toBe("old/plan.md");
    expect(find("../people/ann-lee", "docs/a.md")).toBe("people/Ann-Lee.md");
    // The end of a path.
    expect(find("only")).toBe("docs/deep/only.txt");
    expect(find("deep/only")).toBe("docs/deep/only.txt");
  });

  it("doesn't guess", () => {
    for (const target of ["plan", "ly", "gone", "..", "people", "a:b"])
      expect(find(target)).toBeUndefined();
  });
});
