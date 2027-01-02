import { describe, expect, it } from "vitest";

import type { BoardTab } from "./boardTabs";
import { fileName, openTab, pageAsMarkdown, tabUrl } from "./boardTabs";

const tab = (
  publicId: string,
  type: BoardTab["type"] = "page",
  isDefault = false,
): BoardTab => ({
  publicId,
  type,
  name: null,
  isPublic: false,
  isDefault,
  shortName: null,
  isNarrow: false,
  parentPublicId: null,
});
const tabs = [tab("p1"), tab("board", "board"), tab("calendar", "calendar")];
const opensOnPage = [tab("board", "board"), tab("p1", "page", true)];

describe("a board's tabs in its address", () => {
  it("opens the named one, or the one the board opens on", () => {
    expect(openTab(tabs, "p1")?.publicId).toBe("p1");
    expect(openTab(tabs, undefined)?.publicId).toBe("board");
    expect(openTab(tabs, "gone")?.publicId).toBe("board");
    expect(openTab(opensOnPage, undefined)?.publicId).toBe("p1");
    expect(openTab([], "p1")).toBeUndefined();
    // Someone's own area has My tasks instead, wherever it was dragged to.
    expect(
      openTab([tab("p1"), tab("tasks", "tasks")], undefined)?.publicId,
    ).toBe("tasks");
  });

  it("keeps the filters, closes the card and leaves the default out", () => {
    const path = "/boards/b1?labels=l1&view=calendar&card=c1";
    expect(tabUrl(path, tabs, "p1")).toBe("/boards/b1?labels=l1&view=p1");
    expect(tabUrl(path, tabs, "board")).toBe("/boards/b1?labels=l1");
    expect(tabUrl("/boards/b1", opensOnPage, "board")).toBe(
      "/boards/b1?view=board",
    );
    expect(tabUrl("/boards/b1", opensOnPage, "p1")).toBe("/boards/b1");
  });
});

describe("a page as a file", () => {
  it("starts with its name, once", () => {
    expect(pageAsMarkdown("Links", "One")).toBe("# Links\n\nOne\n");
    expect(pageAsMarkdown("Links", "# Links\n\nOne")).toBe("# Links\n\nOne\n");
    expect(pageAsMarkdown("Links", "")).toBe("# Links\n");
  });

  it("has a name any computer takes", () => {
    expect(fileName("Q1/Q2: plan?")).toBe("Q1 Q2 plan");
    expect(fileName("//")).toBe("page");
  });
});
