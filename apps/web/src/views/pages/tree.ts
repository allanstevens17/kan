import type { BoardTab } from "~/views/board/boardTabs";

// Fork addition: a workspace's pages as a tree. They come as a flat list, in
// which what is under a page follows right after it.

export type TreePage = BoardTab;
type Node = Pick<TreePage, "publicId" | "parentPublicId">;

export interface Row<T extends Node = TreePage> {
  page: T;
  depth: number;
  hasSubpages: boolean;
}

/** A page with the pages it is under, the top one first. */
export const pathTo = <T extends Node>(
  pages: T[],
  publicId: string | null,
): T[] => {
  const page = pages.find((one) => one.publicId === publicId);
  return page ? [...pathTo(pages, page.parentPublicId), page] : [];
};

/** A page with everything under it. */
export const branchOf = <T extends Node>(pages: T[], publicId: string): T[] => {
  const ids = new Set([publicId]);
  return pages.filter((page) => {
    const isIn =
      page.publicId === publicId ||
      (!!page.parentPublicId && ids.has(page.parentPublicId));
    if (isIn) ids.add(page.publicId);
    return isIn;
  });
};

/** What the tree shows, without what is under a folded page. */
export const toRows = <T extends Node>(
  pages: T[],
  isFolded: (publicId: string) => boolean = () => false,
): Row<T>[] => {
  const parents = new Set(pages.map((page) => page.parentPublicId));
  const depths = new Map<string, number>();
  const hidden = new Set<string>();
  const rows: Row<T>[] = [];
  for (const page of pages) {
    const { publicId, parentPublicId } = page;
    const above = parentPublicId ? depths.get(parentPublicId) : undefined;
    const depth = above === undefined ? 0 : above + 1;
    depths.set(publicId, depth);
    const isHidden =
      !!parentPublicId &&
      (hidden.has(parentPublicId) || isFolded(parentPublicId));
    if (isHidden) hidden.add(publicId);
    else rows.push({ page, depth, hasSubpages: parents.has(publicId) });
  }
  return rows;
};

/** Where a page goes: after another one, or first or last under its parent. */
export interface Place {
  parentPublicId: string | null;
  after?: string;
  isFirst?: boolean;
}

/**
 * Where a page lands when its row is dropped on another one, moved sideways by
 * so many levels. It can only go as deep as the row above lets it, and not
 * less deep than the row below.
 */
export const placeAt = <T extends Node>(
  rows: Row<T>[],
  activeId: string,
  overId: string,
  levels: number,
  isFolded: (publicId: string) => boolean = () => false,
): (Place & { depth: number }) | null => {
  const from = rows.findIndex(({ page }) => page.publicId === activeId);
  const to = rows.findIndex(({ page }) => page.publicId === overId);
  const active = rows[from];
  if (!active || to === -1) return null;
  const others = rows.filter((row) => row !== active);
  const above = others.slice(0, to);
  const previous = above.at(-1);
  const deepest = previous ? previous.depth + 1 : 0;
  const shallowest = others[to]?.depth ?? 0;
  // Somewhere else it goes next to the row above. Under it has to be meant.
  const start =
    to === from
      ? active.depth
      : Math.min(active.depth, previous ? previous.depth : 0);
  const depth = Math.max(
    shallowest,
    Math.min(deepest, Math.max(0, start + levels)),
  );

  if (previous && depth > previous.depth) {
    const { publicId } = previous.page;
    return {
      depth,
      parentPublicId: publicId,
      // What is under a folded page can't be seen, so it goes last there.
      isFirst: !(previous.hasSubpages && isFolded(publicId)),
    };
  }
  const sibling = above.filter((row) => row.depth === depth).at(-1);
  return sibling
    ? {
        depth,
        parentPublicId: sibling.page.parentPublicId,
        after: sibling.page.publicId,
      }
    : { depth, parentPublicId: null, isFirst: true };
};

/** The pages with one of them, and all that is under it, somewhere else. */
export const withMoved = <T extends Node>(
  pages: T[],
  publicId: string,
  place: Place,
): T[] => {
  const branch = branchOf(pages, publicId).map((page) =>
    page.publicId === publicId
      ? { ...page, parentPublicId: place.parentPublicId }
      : page,
  );
  const ids = new Set(branch.map((page) => page.publicId));
  const rest = pages.filter((page) => !ids.has(page.publicId));
  const startOf = (id: string) =>
    rest.findIndex((page) => page.publicId === id);
  const endOf = (id: string) => startOf(id) + branchOf(rest, id).length;
  const { parentPublicId, after, isFirst } = place;
  const at = after
    ? endOf(after)
    : isFirst
      ? parentPublicId
        ? startOf(parentPublicId) + 1
        : 0
      : parentPublicId
        ? endOf(parentPublicId)
        : rest.length;
  return [...rest.slice(0, at), ...branch, ...rest.slice(at)];
};

/** Whether a page is at that place already. */
export const isAt = <T extends Node>(
  pages: T[],
  publicId: string,
  place: Place,
) =>
  withMoved(pages, publicId, place).every(
    (page, index) =>
      page.publicId === pages[index]?.publicId &&
      page.parentPublicId === pages[index].parentPublicId,
  );
