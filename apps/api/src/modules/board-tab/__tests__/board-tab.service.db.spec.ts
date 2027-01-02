import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  boardMembers,
  boards,
  pageVersions,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import { db } from "../../../common/session.util.js";
import { BoardService } from "../../board/board.service.js";
import { WorkspaceService } from "../../workspace/workspace.service.js";
import { BoardTabService } from "../board-tab.service.js";

// Runs against the test database with real permission checks.

const tabs = new BoardTabService();
const boardService = new BoardService();
const workspaceService = new WorkspaceService();

let admin: string;
let member: string; // on the board, without the right to edit boards
let stranger: string; // in the workspace, not on the board
let workspace: { id: number; publicId: string; slug: string };
let memberId: number;
let boardPublicId: string;

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

async function addUser(name: string) {
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    name,
    email: `${id}@example.com`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

const join = async (userId: string, role: "admin" | "member") =>
  first(
    await db
      .insert(workspaceMembers)
      .values({
        publicId: generateUID(),
        email: `${userId}@example.com`,
        userId,
        workspaceId: workspace.id,
        createdBy: admin,
        role,
        status: "active",
      })
      .returning({ id: workspaceMembers.id }),
  ).id;

beforeAll(async () => {
  admin = await addUser("Ada");
  member = await addUser("Max");
  stranger = await addUser("Sam");
  const slug = generateUID();
  workspace = {
    ...first(
      await db
        .insert(workspaces)
        .values({
          publicId: generateUID(),
          name: "Tabs",
          slug,
          createdBy: admin,
          createdAt: new Date(),
        })
        .returning({ id: workspaces.id, publicId: workspaces.publicId }),
    ),
    slug,
  };
  await join(admin, "admin");
  memberId = await join(member, "member");
  await join(stranger, "member");
});

beforeEach(async () => {
  boardPublicId = (
    await boardService.create({
      name: `Board ${generateUID()}`,
      workspacePublicId: workspace.publicId,
      lists: [],
      labels: [],
      userId: admin,
    })
  ).publicId;
  const { id } = first(
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId)),
  );
  await db
    .insert(boardMembers)
    .values({ boardId: id, workspaceMemberId: memberId, createdBy: admin });
});

afterEach(async () => {
  await db.delete(boards).where(eq(boards.publicId, boardPublicId));
});

const names = async (publicId = boardPublicId) =>
  (await tabs.getTabs({ boardPublicId: publicId, userId: admin })).results.map(
    (tab) => tab.name ?? tab.type,
  );

const addPage = (name: string, content?: string) =>
  tabs.createPage({ boardPublicId, name, content, userId: admin });

const save = (
  page: { publicId: string; version: { publicId: string } | null },
  content: string,
  userId = admin,
  keepPrevious?: boolean,
) =>
  tabs.savePage({
    pagePublicId: page.publicId,
    content,
    basedOn: page.version?.publicId ?? null,
    keepPrevious,
    userId,
  });

const versionsOf = async (pagePublicId: string) =>
  (await tabs.getPageVersions({ pagePublicId, userId: admin })).results;

const plain = {
  name: null,
  isPublic: false,
  isDefault: false,
  shortName: null,
  isNarrow: false,
  parentPublicId: null,
};

describe("a board's tabs", () => {
  it("are Board and Calendar until something is added", async () => {
    expect(await tabs.getTabs({ boardPublicId, userId: member })).toEqual({
      results: [
        { publicId: "board", type: "board", ...plain },
        { publicId: "calendar", type: "calendar", ...plain },
      ],
    });

    const page = await addPage("Links");
    expect(await names()).toEqual(["board", "calendar", "Links"]);
    const board = await boardService.byId({
      boardPublicId,
      cardView: "summary",
      userId: member,
    });
    expect(board.tabs.at(-1)).toEqual({
      publicId: page.publicId,
      type: "page",
      ...plain,
      name: "Links",
    });
  });

  it("can be renamed and put in another order", async () => {
    const page = await addPage("Links");
    const change = (tab: string, input: object) =>
      tabs.updateTab({ boardPublicId, tab, ...input, userId: admin });

    await change(page.publicId, { index: 0 });
    expect(await names()).toEqual(["Links", "board", "calendar"]);
    await change("calendar", { afterTab: page.publicId, name: "Dates" });
    expect(await names()).toEqual(["Links", "Dates", "board"]);
    await change("board", { beforeTab: page.publicId });
    expect(await names()).toEqual(["board", "Links", "Dates"]);

    await expect(change("board", { afterTab: "board" })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      change("board", { index: 1, afterTab: "calendar" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(change("board", {})).rejects.toMatchObject({ status: 400 });
    await expect(change("nothing_here", { index: 0 })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("can be removed and brought back with everything on them", async () => {
    const page = await addPage("Links", "Hello");
    const on = { boardPublicId, userId: admin };
    await tabs.removeTab({ ...on, tab: page.publicId });
    expect(await names()).toEqual(["board", "calendar"]);
    await expect(
      tabs.getPage({ pagePublicId: page.publicId, userId: admin }),
    ).rejects.toMatchObject({ status: 404 });
    for (const tab of ["board", "calendar"])
      await expect(tabs.removeTab({ ...on, tab })).rejects.toMatchObject({
        status: 400,
      });

    const removed = await tabs.getRemovedTabs(on);
    expect(removed.results).toMatchObject([
      { publicId: page.publicId, removedBy: "Ada" },
    ]);

    await tabs.restoreTab({ ...on, tab: page.publicId });
    expect(await names()).toEqual(["board", "calendar", "Links"]);
    expect(
      (await tabs.getPage({ pagePublicId: page.publicId, userId: admin }))
        .content,
    ).toBe("Hello");
  });

  it("can be told apart by how they start once removed", async () => {
    const page = await addPage(
      "New page",
      "# Brand\n\n| What | Link |\n| --- | :-: |\n| **Logo** | [Open](https://example.com) |\n\n- [x] Done",
    );
    const on = { boardPublicId, userId: admin };
    await tabs.removeTab({ ...on, tab: page.publicId });
    expect((await tabs.getRemovedTabs(on)).results).toMatchObject([
      { excerpt: "Brand What Link Logo Open Done" },
    ]);
  });

  it("can be deleted for good, but only once removed", async () => {
    const page = await addPage("Links", "Hello");
    const on = { boardPublicId, userId: admin };
    const deleteFor = (userId: string) =>
      tabs.deleteRemovedPage({
        boardPublicId,
        pagePublicId: page.publicId,
        userId,
      });
    await tabs.addComment({
      pagePublicId: page.publicId,
      comment: "Hi",
      userId: admin,
    });

    await expect(deleteFor(admin)).rejects.toMatchObject({ status: 404 });
    expect(await names()).toEqual(["board", "calendar", "Links"]);

    await tabs.removeTab({ ...on, tab: page.publicId });
    await expect(deleteFor(member)).rejects.toMatchObject({ status: 403 });
    await expect(deleteFor(stranger)).rejects.toMatchObject({ status: 404 });
    await deleteFor(admin);

    expect((await tabs.getRemovedTabs(on)).results).toEqual([]);
    await expect(
      tabs.restoreTab({ ...on, tab: page.publicId }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("open on the one set as default, until it is removed", async () => {
    const page = await addPage("Links");
    const on = { boardPublicId, userId: admin };
    const opensOn = async () =>
      (await tabs.getTabs(on)).results
        .filter((tab) => tab.isDefault)
        .map((tab) => tab.publicId);

    // What the list of boards says, to show while the board loads.
    const listed = async () =>
      (
        await boardService.all({
          workspacePublicId: workspace.publicId,
          userId: admin,
        })
      ).find(({ publicId }) => publicId === boardPublicId)?.opensOn;
    expect(await listed()).toBe("board");

    await tabs.updateTab({ ...on, tab: "calendar", isDefault: true });
    await tabs.updateTab({ ...on, tab: page.publicId, isDefault: true });
    expect(await opensOn()).toEqual([page.publicId]);
    expect(await listed()).toBe("page");
    await tabs.removeTab({ ...on, tab: page.publicId });
    expect(await listed()).toBe("board");
    await tabs.restoreTab({ ...on, tab: page.publicId });
    expect(await opensOn()).toEqual([]);
  });

  it("are changed by those who can edit the board only", async () => {
    const page = await addPage("Links");
    const calls = (userId: string) => [
      tabs.createPage({ boardPublicId, name: "Mine", userId }),
      tabs.updateTab({ boardPublicId, tab: "board", index: 1, userId }),
      tabs.removeTab({ boardPublicId, tab: page.publicId, userId }),
      tabs.restoreTab({ boardPublicId, tab: page.publicId, userId }),
      tabs.getRemovedTabs({ boardPublicId, userId }),
    ];
    for (const userId of [member, stranger])
      for (const result of await Promise.allSettled(calls(userId)))
        expect(result).toMatchObject({
          status: "rejected",
          // Who isn't on the board doesn't learn that it exists.
          reason: { status: userId === member ? 403 : 404 },
        });
    expect(await names()).toEqual(["board", "calendar", "Links"]);
  });

  it("don't reach a page on another board", async () => {
    const page = await addPage("Links");
    const other = await boardService.create({
      name: "Other",
      workspacePublicId: workspace.publicId,
      lists: [],
      labels: [],
      userId: admin,
    });
    await expect(
      tabs.removeTab({
        boardPublicId: other.publicId,
        tab: page.publicId,
        userId: admin,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("come along, with their text, when a board is copied", async () => {
    const page = await addPage("How we work", "Read me");
    const on = { boardPublicId, userId: admin };
    await tabs.updateTab({
      ...on,
      tab: page.publicId,
      index: 0,
      isDefault: true,
      isNarrow: true,
    });
    const copy = await boardService.create({
      name: "Copy",
      workspacePublicId: workspace.publicId,
      lists: [],
      labels: [],
      sourceBoardPublicId: boardPublicId,
      userId: admin,
    });

    expect(await names(copy.publicId)).toEqual([
      "How we work",
      "board",
      "calendar",
    ]);
    const copied = first(
      (await tabs.getTabs({ boardPublicId: copy.publicId, userId: admin }))
        .results,
    );
    expect(copied.publicId).not.toBe(page.publicId);
    expect(copied).toMatchObject({ isDefault: true, isNarrow: true });
    expect(
      (await tabs.getPage({ pagePublicId: copied.publicId, userId: admin }))
        .content,
    ).toBe("Read me");
  });
});

describe("a page", () => {
  it("is read by everyone on the board and written by those who edit cards", async () => {
    const page = await addPage("Links");
    expect(page).toMatchObject({ content: "", version: null });

    const saved = await save(page, "From Max", member);
    expect(saved.content).toBe("From Max");
    expect(saved.version?.savedBy).toEqual({ name: "Max", agent: null });

    const on = { pagePublicId: page.publicId, userId: stranger };
    await expect(tabs.getPage(on)).rejects.toMatchObject({ status: 404 });
    await expect(tabs.getPageVersions(on)).rejects.toMatchObject({
      status: 404,
    });
    await expect(save(saved, "No", stranger)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("refuses text written from an older version", async () => {
    const page = await addPage("Links", "One");
    const theirs = await save(page, "Two", member);

    await expect(save(page, "Mine")).rejects.toMatchObject({
      status: 409,
      response: { code: "page_changed" },
    });
    expect(
      (await tabs.getPage({ pagePublicId: page.publicId, userId: admin }))
        .content,
    ).toBe("Two");
    // The same person in a second window counts as someone else.
    await save(theirs, "Two and a bit", member);
    await expect(save(theirs, "Three", member)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("goes on with one version while someone keeps writing", async () => {
    let page = await addPage("Links");
    page = await save(page, "One");
    page = await save(page, "One two");
    expect(await versionsOf(page.publicId)).toHaveLength(1);

    page = await save(page, "One two three", member);
    expect(await versionsOf(page.publicId)).toHaveLength(2);

    // Clearing it, or asking to, leaves what was there in the history.
    page = await save(page, "", member);
    expect(await versionsOf(page.publicId)).toHaveLength(3);
    page = await save(page, "x", member, true);
    expect(await versionsOf(page.publicId)).toHaveLength(4);

    await db
      .update(pageVersions)
      .set({ createdAt: new Date(Date.now() - 11 * 60_000) })
      .where(eq(pageVersions.publicId, page.version?.publicId ?? ""));
    await save(page, "x y", member);
    expect(await versionsOf(page.publicId)).toHaveLength(5);
  });

  it("goes back to an older version without losing the newer one", async () => {
    const one = await addPage("Links", "One");
    await save(one, "Two", member);
    const versions = await versionsOf(one.publicId);
    const at = (index: number) => ({
      pagePublicId: one.publicId,
      versionPublicId: versions[index]?.publicId ?? "",
      userId: member,
    });
    expect((await tabs.getPageVersion(at(1))).content).toBe("One");
    expect((await tabs.restorePageVersion(at(1))).content).toBe("One");
    expect(await versionsOf(one.publicId)).toHaveLength(3);

    const other = await addPage("Other", "Else");
    await expect(
      tabs.getPageVersion({ ...at(0), pagePublicId: other.publicId }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("is hidden from visitors of a public board until someone shows it", async () => {
    const page = await addPage("Links", "For all");
    await addPage("Private", "Not for all");
    await boardService.update({
      boardPublicId,
      visibility: "public",
      userId: admin,
    });
    const { slug } = await boardService
      .byId({ boardPublicId, cardView: "summary", userId: admin })
      .then((board) => board);
    const visible = async () =>
      (
        await boardService.bySlug({
          workspaceSlug: workspace.slug,
          boardSlug: slug,
        })
      ).pages;
    expect(await visible()).toEqual([]);

    const show = (tab: string) =>
      tabs.updateTab({ boardPublicId, tab, isPublic: true, userId: admin });
    await show(page.publicId);
    expect(await visible()).toEqual([
      {
        publicId: page.publicId,
        name: "Links",
        shortName: null,
        isNarrow: false,
        content: "For all",
      },
    ]);
    await expect(show("board")).rejects.toMatchObject({ status: 400 });

    // Removed and brought back, it has to be shown again.
    const on = { boardPublicId, tab: page.publicId, userId: admin };
    await tabs.removeTab(on);
    await tabs.restoreTab(on);
    expect(await visible()).toEqual([]);
  });

  it("can have a shorter name for its tab", async () => {
    const on = { boardPublicId, userId: admin };
    const page = await tabs.createPage({
      ...on,
      name: "The new website, first look",
      shortName: "Website",
    });
    const tab = page.publicId;
    const nameOf = async () => {
      const { results } = await tabs.getTabs(on);
      const found = results.find(({ publicId }) => publicId === tab);
      return [found?.name, found?.shortName];
    };
    expect(page.name).toBe("The new website, first look");
    expect(await nameOf()).toEqual(["The new website, first look", "Website"]);

    await tabs.updateTab({ ...on, tab, name: "The new website" });
    expect(await nameOf()).toEqual(["The new website", "Website"]);

    // A copy has a name of its own, and its tab says that one.
    const copy = await tabs.createPage({ ...on, name: "Copy", copyOf: tab });
    expect((await tabs.getTabs(on)).results).toContainEqual(
      expect.objectContaining({ publicId: copy.publicId, shortName: null }),
    );

    await tabs.updateTab({ ...on, tab, shortName: null });
    expect(await nameOf()).toEqual(["The new website", null]);
    await expect(
      tabs.updateTab({ ...on, tab: "board", shortName: "Work" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("can be copied, next to the one it came from", async () => {
    const page = await addPage("Links", "One");
    await addPage("Last");
    const on = { boardPublicId, userId: admin };
    await tabs.updateTab({ ...on, tab: page.publicId, isNarrow: true });
    const copy = await tabs.createPage({
      ...on,
      name: "Links (copy)",
      copyOf: page.publicId,
    });
    expect(copy).toMatchObject({ content: "One", isNarrow: true });
    expect(await names()).toEqual([
      "board",
      "calendar",
      "Links",
      "Links (copy)",
      "Last",
    ]);

    for (const copyOf of ["board", "nothing_here"])
      await expect(
        tabs.createPage({ ...on, name: "No", copyOf }),
      ).rejects.toMatchObject({ status: 404 });
    await expect(
      tabs.updateTab({ ...on, tab: "board", isNarrow: true }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("has comments, which their author can change", async () => {
    const page = await addPage("Links");
    const on = { pagePublicId: page.publicId };
    const comment = await tabs.addComment({
      ...on,
      comment: "<p>One</p>",
      userId: member,
    });
    expect(comment).toMatchObject({
      comment: "<p>One</p>",
      updatedAt: null,
      createdBy: { id: member, name: "Max" },
      agent: null,
    });
    // A workspace can keep them from its members.
    expect(comment.createdBy).not.toHaveProperty("email");
    await tabs.addComment({ ...on, comment: "<p>Two</p>", userId: admin });

    const at = { ...on, commentPublicId: comment.publicId };
    const edit = (userId: string) =>
      tabs.updateComment({ ...at, comment: "<p>New</p>", userId });
    await expect(edit(stranger)).rejects.toMatchObject({ status: 404 });
    expect((await edit(member)).updatedAt).not.toBeNull();
    const all = async () =>
      (await tabs.getComments({ ...on, userId: member })).results.map(
        ({ comment }) => comment,
      );
    expect(await all()).toEqual(["<p>New</p>", "<p>Two</p>"]);
    await expect(
      tabs.getComments({ ...on, userId: stranger }),
    ).rejects.toMatchObject({ status: 404 });

    const other = await addPage("Other");
    await expect(
      tabs.deleteComment({
        ...at,
        pagePublicId: other.publicId,
        userId: admin,
      }),
    ).rejects.toMatchObject({ status: 404 });
    await tabs.deleteComment({ ...at, userId: member });
    expect(await all()).toEqual(["<p>Two</p>"]);
    expect((await tabs.getPage({ ...on, userId: member })).commentCount).toBe(
      1,
    );
  });

  it("is only commented on by those who may", async () => {
    const page = await addPage("Links");
    const on = { pagePublicId: page.publicId };
    const { publicId } = await tabs.addComment({
      ...on,
      comment: "<p>Ada's</p>",
      userId: admin,
    });
    const setRole = (role: "guest" | "member") =>
      db
        .update(workspaceMembers)
        .set({ role })
        .where(eq(workspaceMembers.id, memberId));
    await setRole("guest");
    const at = { ...on, commentPublicId: publicId, userId: member };
    const results = await Promise.allSettled([
      tabs.addComment({ ...on, comment: "<p>Mine</p>", userId: member }),
      tabs.updateComment({ ...at, comment: "<p>Mine</p>" }),
      tabs.deleteComment(at),
    ]);
    for (const result of results)
      expect(result).toMatchObject({
        status: "rejected",
        reason: { status: 403 },
      });
    expect((await tabs.getComments(at)).results).toHaveLength(1);
    await setRole("member");
  });

  it("is found by its name and by the words on it", async () => {
    const word = `zebra${generateUID()}`;
    const page = await addPage("Suppliers", `| Who |\n| --- |\n| ${word} |`);
    const search = async (query: string, userId = admin, type?: "card") =>
      (
        await workspaceService.search({
          workspacePublicId: workspace.publicId,
          query,
          type,
          limit: 10,
          userId,
        })
      ).results.map(({ publicId }) => publicId);

    expect(await search(word)).toEqual([page.publicId]);
    expect(await search("supplie", member)).toContain(page.publicId);
    expect(await search(word, stranger)).toEqual([]);
    expect(await search(word, admin, "card")).toEqual([]);
    await save(page, "Nothing");
    expect(await search(word)).toEqual([]);
  });

  it("is gone with its board", async () => {
    const page = await addPage("Links");
    await boardService.delete({ boardPublicId, userId: admin });
    await expect(
      tabs.getPage({ pagePublicId: page.publicId, userId: admin }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
