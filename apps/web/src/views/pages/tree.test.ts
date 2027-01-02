import { expect, it } from "vitest";

import { branchOf, isAt, pathTo, placeAt, toRows, withMoved } from "./tree";

// brand > (voice > tone, claims), legal
const page = (publicId: string, parentPublicId: string | null = null) => ({
  publicId,
  parentPublicId,
});
const pages = [
  page("brand"),
  page("voice", "brand"),
  page("tone", "voice"),
  page("claims", "brand"),
  page("legal"),
];
const draw = (tree: ReturnType<typeof page>[]) =>
  toRows(tree).map(({ page, depth }) => ".".repeat(depth) + page.publicId);
const rows = toRows(pages);

it("says what a page is under, and what is under it", () => {
  expect(pathTo(pages, "tone").map((one) => one.publicId)).toEqual([
    "brand",
    "voice",
    "tone",
  ]);
  expect(pathTo(pages, "gone")).toEqual([]);
  expect(branchOf(pages, "voice").map((one) => one.publicId)).toEqual([
    "voice",
    "tone",
  ]);
  expect(branchOf(pages, "legal")).toHaveLength(1);
});

it("hides everything under a folded page", () => {
  const shown = toRows(pages, (id) => id === "brand");
  expect(shown.map((row) => [row.page.publicId, row.hasSubpages])).toEqual([
    ["brand", true],
    ["legal", false],
  ]);
});

it("drops a page between others, as deep as they allow", () => {
  // Under claims, next to claims, next to brand: whatever it is moved sideways.
  expect(placeAt(rows, "legal", "legal", 5)).toMatchObject({
    parentPublicId: "claims",
    isFirst: true,
  });
  expect(placeAt(rows, "legal", "legal", 1)).toMatchObject({
    parentPublicId: "brand",
    after: "claims",
  });
  expect(placeAt(rows, "legal", "legal", 0)).toMatchObject({
    parentPublicId: null,
    after: "brand",
  });
  // Between voice and tone there is only one place.
  expect(placeAt(rows, "legal", "tone", 0)).toMatchObject({
    parentPublicId: "voice",
    isFirst: true,
  });
  expect(placeAt(rows, "legal", "brand", 3)).toEqual({
    depth: 0,
    parentPublicId: null,
    isFirst: true,
  });
  expect(placeAt(rows, "tone", "legal", 0)).toMatchObject({
    parentPublicId: null,
    after: "legal",
  });
  expect(placeAt(rows, "tone", "legal", 1)).toMatchObject({
    parentPublicId: "legal",
    isFirst: true,
  });
  expect(placeAt(rows, "legal", "gone", 0)).toBeNull();
});

it("puts a page last in a folded one", () => {
  const isFolded = (id: string) => id === "brand";
  expect(
    placeAt(toRows(pages, isFolded), "legal", "legal", 1, isFolded),
  ).toMatchObject({ parentPublicId: "brand", isFirst: false });
});

it("moves a page with everything under it", () => {
  expect(draw(withMoved(pages, "voice", { parentPublicId: "legal" }))).toEqual([
    "brand",
    ".claims",
    "legal",
    ".voice",
    "..tone",
  ]);
  expect(
    draw(
      withMoved(pages, "legal", { parentPublicId: "brand", after: "voice" }),
    ),
  ).toEqual(["brand", ".voice", "..tone", ".legal", ".claims"]);
  expect(
    draw(withMoved(pages, "tone", { parentPublicId: null, isFirst: true })),
  ).toEqual(["tone", "brand", ".voice", ".claims", "legal"]);
  expect(
    draw(
      withMoved(pages, "claims", { parentPublicId: "brand", isFirst: true }),
    ),
  ).toEqual(["brand", ".claims", ".voice", "..tone", "legal"]);
  expect(draw(withMoved(pages, "tone", { parentPublicId: null }))).toEqual([
    "brand",
    ".voice",
    ".claims",
    "legal",
    "tone",
  ]);
});

it("knows a page that stays where it is", () => {
  expect(
    isAt(pages, "claims", { parentPublicId: "brand", after: "voice" }),
  ).toBe(true);
  expect(isAt(pages, "claims", { parentPublicId: null, after: "brand" })).toBe(
    false,
  );
});
