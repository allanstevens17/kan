import type { BoardDetail } from "~/utils/boardCache";

// Fork addition: the tabs of a board, and how the address names one.

export type BoardTab = BoardDetail["tabs"][number];

export const MAX_TAB_NAME_LENGTH = 100;

/** What an open page offers to do with it, on a board and in the Pages area. */
export interface PageActions {
  rename: (tab: BoardTab, name: string) => void;
  duplicate: (tab: BoardTab) => Promise<unknown>;
  copyLink: (tab: BoardTab) => Promise<unknown>;
  setNarrow: (tab: BoardTab, isNarrow: boolean) => void;
  /** Only on a board, which is what can have visitors. */
  setPublic?: (tab: BoardTab, isPublic: boolean) => void;
  moveTo?: { label: string; open: (tab: BoardTab) => void };
  removeLabel: string;
  remove: (tab: BoardTab) => void;
}

/** What a board opens on: the tab set as default, or else Board or My tasks. */
export const defaultTab = <
  T extends Pick<BoardTab, "type"> & { isDefault?: boolean },
>(
  tabs: T[],
) =>
  tabs.find((tab) => tab.isDefault) ??
  tabs.find((tab) => tab.type === "board" || tab.type === "tasks") ??
  tabs[0];

/** The tab in ?view=, or the one the board opens on. */
export const openTab = (
  tabs: BoardTab[],
  view: string | string[] | undefined,
) => tabs.find((tab) => tab.publicId === view) ?? defaultTab(tabs);

/** The same address with another tab open, and no card. */
export function tabUrl(
  asPath: string,
  tabs: (Pick<BoardTab, "publicId" | "type"> & { isDefault?: boolean })[],
  publicId: string,
) {
  const url = new URL(asPath, "http://localhost");
  url.searchParams.delete("card");
  if (defaultTab(tabs)?.publicId === publicId) url.searchParams.delete("view");
  else url.searchParams.set("view", publicId);
  return `${url.pathname}${url.search}`;
}

/** A page as a markdown file, with its name as the title. */
export function pageAsMarkdown(name: string, text: string) {
  const title = `# ${name}`;
  const body = text.trim();
  // Unless the page starts with it already.
  const isTitled = body.split("\n", 1)[0]?.trim() === title;
  return `${isTitled || !body ? body || title : `${title}\n\n${body}`}\n`;
}

/** What may be in a file's name on any computer. */
export const fileName = (name: string) =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, " ").trim() || "page";
