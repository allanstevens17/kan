// Fork addition: the address of a page, on a board or in the workspace's Pages.

export const PAGES_URL = "/pages";

/** With `hash`, such as "#comments", it opens at a part of the page. */
export const pageUrl = (
  page: { publicId: string; boardPublicId: string; isInPages: boolean },
  hash = "",
) =>
  page.isInPages
    ? `${PAGES_URL}/${page.publicId}${hash}`
    : `/boards/${page.boardPublicId}?view=${page.publicId}${hash}`;
