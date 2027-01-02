import { eq } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";

import type { CurrentAgent } from "@kan/db/agent-context";
import { setAgentReader } from "@kan/db/agent-context";
import {
  boardMembers,
  boards,
  boardTabs,
  githubConnections,
  githubFiles,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { ForYouService } from "../../for-you/for-you.service.js";
import { ListService } from "../../list/list.service.js";
import { QuestionService } from "../../question/question.service.js";
import { WorkspaceService } from "../../workspace/workspace.service.js";
import { PagesAreaService } from "../pages-area.service.js";

// Runs against the test database with real permission checks.

const pages = new PagesAreaService();
const tabs = new BoardTabService();
const questions = new QuestionService(tabs);
const forYou = new ForYouService();
const boardService = new BoardService();
const workspaceService = new WorkspaceService();

interface Person {
  id: string;
  member: string;
  memberId: number;
}
let workspace: { id: number; publicId: string };
let ada: Person; // admin
let max: Person; // a member, on no board
let gus: Person; // a guest
let area: string;
let board: { id: number; publicId: string };

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

async function addPerson(role: "admin" | "member" | "guest") {
  const id = crypto.randomUUID();
  const email = `${id}@example.com`;
  await db.insert(users).values({
    id,
    name: role,
    email,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const member = first(
    await db
      .insert(workspaceMembers)
      .values({
        publicId: generateUID(),
        email,
        userId: id,
        workspaceId: workspace.id,
        createdBy: id,
        role,
        status: "active",
      })
      .returning({
        memberId: workspaceMembers.id,
        member: workspaceMembers.publicId,
      }),
  );
  return { id, ...member };
}

const idOf = async (publicId: string) =>
  first(
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, publicId)),
  ).id;

beforeEach(async () => {
  workspace = first(
    await db
      .insert(workspaces)
      .values({ publicId: generateUID(), name: "Home", slug: generateUID() })
      .returning({ id: workspaces.id, publicId: workspaces.publicId }),
  );
  ada = await addPerson("admin");
  max = await addPerson("member");
  gus = await addPerson("guest");
  area = (await open(max)).boardPublicId;
  const { publicId } = await boardService.create({
    name: "Board",
    workspacePublicId: workspace.publicId,
    lists: [],
    labels: [],
    userId: ada.id,
  });
  board = { publicId, id: await idOf(publicId) };
});

const open = (person: Person) =>
  pages.open({ workspacePublicId: workspace.publicId, userId: person.id });

/** The tree as names, each with a dot for every page above it. */
const tree = async (person = ada) => {
  const { results } = await open(person);
  const depth = (publicId: string | null): number => {
    const page = results.find((one) => one.publicId === publicId);
    return page ? 1 + depth(page.parentPublicId) : 0;
  };
  return results.map(
    (page) => ".".repeat(depth(page.publicId) - 1) + String(page.name),
  );
};

const add = async (name: string, parentPage?: string, by = ada) =>
  (
    await tabs.createPage({
      boardPublicId: area,
      name,
      content: `Words of ${name}`,
      parentPage,
      userId: by.id,
    })
  ).publicId;
const change = (
  tab: string,
  input: Partial<Parameters<BoardTabService["updateTab"]>[0]>,
  by = ada,
) => tabs.updateTab({ boardPublicId: area, tab, userId: by.id, ...input });
const on = (tab: string) => ({ boardPublicId: area, tab, userId: ada.id });

/** Brand with Voice and Claims under it, Tone under Voice, then Legal. */
const fill = async () => {
  const brand = await add("Brand");
  const voice = await add("Voice", brand);
  const claims = await add("Claims", brand);
  const tone = await add("Tone", voice);
  const legal = await add("Legal");
  return { brand, voice, claims, tone, legal };
};

/** Does something as an agent of this person that only has these boards. */
const asAgent = async <T>(
  person: Person,
  boardIds: number[],
  work: () => Promise<T>,
) => {
  const agent: CurrentAgent = {
    userId: person.id,
    agentId: 1,
    connectionId: 1,
    name: "Agent",
    tool: "other",
    otherWorkspaces: "none",
    workspaces: new Map([[workspace.id, "boards"]]),
    boardIds: new Set(boardIds),
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
  };
  setAgentReader(() => agent);
  try {
    return await work();
  } finally {
    setAgentReader(() => undefined);
  }
};

const addFilePage = async (boardId: number) => {
  const connection = first(
    await db
      .insert(githubConnections)
      .values({
        publicId: generateUID(),
        workspaceId: workspace.id,
        installationId: Math.floor(Math.random() * 1e9),
        account: "acme",
        repositoryIds: [1],
        createdBy: ada.id,
      })
      .returning({ id: githubConnections.id }),
  );
  const publicId = generateUID();
  const tab = first(
    await db
      .insert(boardTabs)
      .values({ publicId, boardId, type: "page", name: "File", position: "z" })
      .returning({ id: boardTabs.id }),
  );
  await db.insert(githubFiles).values({
    publicId,
    tabId: tab.id,
    connectionId: connection.id,
    repositoryId: 1,
    repository: "acme/docs",
    branch: "main",
    path: "file.md",
    createdBy: ada.id,
  });
  return publicId;
};

it("has one area per workspace, whoever opens it first", async () => {
  const opened = await Promise.all([open(ada), open(max), open(gus)]);

  expect(new Set(opened.map((one) => one.boardPublicId))).toEqual(
    new Set([area]),
  );
  expect(opened[0].results).toEqual([]);
});

it("lists the tree in reading order", async () => {
  const { voice } = await fill();

  expect(await tree()).toEqual([
    "Brand",
    ".Voice",
    "..Tone",
    ".Claims",
    "Legal",
  ]);
  const { results } = await open(ada);
  expect(results.find(({ name }) => name === "Tone")?.parentPublicId).toBe(
    voice,
  );
});

it("moves a page with what is under it", async () => {
  const { brand, voice, claims, tone, legal } = await fill();

  await change(voice, { parentPage: legal });
  expect(await tree()).toEqual([
    "Brand",
    ".Claims",
    "Legal",
    ".Voice",
    "..Tone",
  ]);

  await change(voice, { beforeTab: brand });
  expect(await tree()).toEqual(["Voice", ".Tone", "Brand", ".Claims", "Legal"]);

  await change(legal, { afterTab: claims });
  await change(tone, { parentPage: null });
  expect(await tree()).toEqual(["Voice", "Brand", ".Claims", ".Legal", "Tone"]);

  await change(tone, { parentPage: brand, index: 0 });
  expect(await tree()).toEqual([
    "Voice",
    "Brand",
    ".Tone",
    ".Claims",
    ".Legal",
  ]);
});

it("never puts a page under itself", async () => {
  const { brand, voice, tone } = await fill();
  const before = await tree();

  for (const place of [
    { parentPage: brand },
    { parentPage: voice },
    { parentPage: tone },
    { afterTab: tone },
  ])
    await expect(change(brand, place)).rejects.toThrow("can't go under itself");
  await expect(change(brand, { parentPage: "nowhere" })).rejects.toThrow(
    "wasn't found",
  );
  expect(await tree()).toEqual(before);
});

it("keeps a page where it is when only its name changes", async () => {
  const { voice } = await fill();

  await change(voice, { name: "How we sound" });

  expect((await tree())[1]).toBe(".How we sound");
});

it("copies a page next to itself, without what is under it", async () => {
  const { voice } = await fill();

  await tabs.createPage({
    boardPublicId: area,
    name: "Voice 2",
    copyOf: voice,
    userId: ada.id,
  });

  expect(await tree()).toEqual([
    "Brand",
    ".Voice",
    "..Tone",
    ".Voice 2",
    ".Claims",
    "Legal",
  ]);
});

it("removes what is under a page along with it, and brings it all back", async () => {
  const { brand, voice } = await fill();

  await tabs.removeTab(on(voice));
  await tabs.removeTab(on(brand));
  expect(await tree()).toEqual(["Legal"]);
  const removed = await tabs.getRemovedTabs({
    boardPublicId: area,
    userId: ada.id,
  });
  expect(
    removed.results.map(({ name, subpageCount }) => [name, subpageCount]),
  ).toEqual([
    ["Brand", 1],
    ["Voice", 1],
  ]);

  await tabs.restoreTab(on(brand));
  expect(await tree()).toEqual(["Legal", "Brand", ".Claims"]);
  await tabs.restoreTab(on(voice));
  expect(await tree()).toEqual([
    "Legal",
    "Brand",
    ".Claims",
    ".Voice",
    "..Tone",
  ]);
});

it("brings a page back at the top when the one above it is gone", async () => {
  const { brand, voice } = await fill();
  await tabs.removeTab(on(voice));
  await tabs.removeTab(on(brand));

  await tabs.restoreTab(on(voice));

  expect(await tree()).toEqual(["Legal", "Voice", ".Tone"]);
});

it("deletes a removed page for good with what went along", async () => {
  const { brand } = await fill();
  await tabs.removeTab(on(brand));

  await tabs.deleteRemovedPage({
    boardPublicId: area,
    pagePublicId: brand,
    userId: ada.id,
  });

  const left = await db
    .select({ name: boardTabs.name })
    .from(boardTabs)
    .where(eq(boardTabs.boardId, await idOf(area)));
  expect(left).toEqual([{ name: "Legal" }]);
});

it("lets everyone read, members write, and only board editors change the tree", async () => {
  const { brand } = await fill();

  for (const person of [max, gus]) {
    expect(await tree(person)).toHaveLength(5);
    expect(
      (await tabs.getPage({ pagePublicId: brand, userId: person.id })).content,
    ).toBe("Words of Brand");
  }
  const { version } = await tabs.getPage({
    pagePublicId: brand,
    userId: max.id,
  });
  const save = (by: Person) =>
    tabs.savePage({
      pagePublicId: brand,
      content: "New",
      basedOn: version?.publicId ?? null,
      userId: by.id,
    });
  await expect(save(gus)).rejects.toThrow("permission");
  expect((await save(max)).content).toBe("New");

  // Opening it first doesn't make it theirs.
  await expect(add("Mine", undefined, max)).rejects.toThrow("permission");
  await expect(change(brand, { name: "Mine" }, max)).rejects.toThrow(
    "permission",
  );
});

it("isn't a board to anyone", async () => {
  const boardsOf = (userId: string) =>
    boardService.all({ workspacePublicId: workspace.publicId, userId });

  for (const person of [ada, max])
    expect(JSON.stringify(await boardsOf(person.id))).not.toContain(area);
  const refused = "Pages area, not a board";
  await expect(
    new ListService().create({
      name: "To do",
      boardPublicId: area,
      userId: ada.id,
    }),
  ).rejects.toThrow(refused);
  await expect(
    boardService.delete({ boardPublicId: area, userId: ada.id }),
  ).rejects.toThrow(refused);
  await expect(
    boardService.update({
      boardPublicId: area,
      visibility: "public",
      userId: ada.id,
    }),
  ).rejects.toThrow(refused);
  const { brand } = await fill();
  await expect(change(brand, { isPublic: true })).rejects.toThrow(refused);
  await expect(change(brand, { isDefault: true })).rejects.toThrow(
    "first page",
  );
});

it("only has pages under pages in the area", async () => {
  const page = await tabs.createPage({
    boardPublicId: board.publicId,
    name: "One",
    userId: ada.id,
  });

  await expect(
    tabs.createPage({
      boardPublicId: board.publicId,
      name: "Two",
      parentPage: page.publicId,
      userId: ada.id,
    }),
  ).rejects.toThrow("under another page");
});

it("finds its pages in search, and says where they are", async () => {
  const { tone } = await fill();

  const { results } = await workspaceService.search({
    workspacePublicId: workspace.publicId,
    query: "Words of Tone",
    limit: 5,
    userId: max.id,
  });

  expect(results[0]).toMatchObject({
    type: "page",
    publicId: tone,
    isInPages: true,
  });
});

it("moves a page from a board with everything on it", async () => {
  const { brand } = await fill();
  const page = await tabs.createPage({
    boardPublicId: board.publicId,
    name: "Prices",
    content: "Old",
    userId: ada.id,
  });
  const pagePublicId = page.publicId;
  await change(pagePublicId, {
    boardPublicId: board.publicId,
    isDefault: true,
  });
  await tabs.addComment({ pagePublicId, comment: "Hi", userId: ada.id });
  await questions.ask({
    pagePublicId,
    kind: "do",
    title: "Sign it",
    people: [ada.member],
    userId: ada.id,
  });
  const before = await tabs.getPage({ pagePublicId, userId: ada.id });
  const versions = await tabs.getPageVersions({
    pagePublicId,
    userId: ada.id,
  });
  await expect(
    pages.getPlace({ pagePublicId, userId: max.id }),
  ).rejects.toThrow("not found");

  const place = await pages.movePage({
    pagePublicId,
    parentPage: brand,
    userId: ada.id,
  });

  expect(place).toEqual({
    publicId: pagePublicId,
    boardPublicId: area,
    workspacePublicId: workspace.publicId,
    isInPages: true,
  });
  expect(await tree(max)).toContain(".Prices");
  expect(
    (
      await tabs.getTabs({ boardPublicId: board.publicId, userId: ada.id })
    ).results.map(({ publicId }) => publicId),
  ).toEqual(["board", "calendar"]);
  expect(await tabs.getPage({ pagePublicId, userId: max.id })).toMatchObject({
    content: before.content,
    commentCount: 1,
    board: { publicId: area, isPagesArea: true },
  });
  expect(await tabs.getPageVersions({ pagePublicId, userId: max.id })).toEqual(
    versions,
  );
  expect(
    (await questions.getForPage({ pagePublicId, userId: max.id })).results,
  ).toHaveLength(1);
  await expect(
    pages.movePage({ pagePublicId, parentPage: null, userId: ada.id }),
  ).rejects.toThrow("already");
});

it("only moves a page for someone who may do so on both sides", async () => {
  await db.insert(boardMembers).values({
    boardId: board.id,
    workspaceMemberId: max.memberId,
    createdBy: ada.id,
  });
  const page = await tabs.createPage({
    boardPublicId: board.publicId,
    name: "Prices",
    userId: ada.id,
  });
  const move = (pagePublicId: string, by: Person) =>
    pages.movePage({ pagePublicId, parentPage: null, userId: by.id });

  await expect(move(page.publicId, max)).rejects.toThrow("permission");

  // An admin can read someone's For you area, not hand it to everyone.
  const { boardPublicId } = await forYou.open({
    workspacePublicId: workspace.publicId,
    userId: max.id,
  });
  const own = await tabs.createPage({
    boardPublicId,
    name: "Mine",
    userId: max.id,
  });
  await expect(move(own.publicId, ada)).rejects.toThrow("Only its owner");
  await expect(move(own.publicId, max)).rejects.toThrow("permission");
});

it("moves a GitHub file only for a person who may show it", async () => {
  const file = await addFilePage(board.id);
  const move = () =>
    pages.movePage({ pagePublicId: file, parentPage: null, userId: ada.id });

  await expect(
    asAgent(ada, [board.id, await idOf(area)], move),
  ).rejects.toThrow("Only an admin");
  expect((await move()).isInPages).toBe(true);
  expect((await open(max)).results).toMatchObject([
    { publicId: file, type: "file" },
  ]);
});

it("is closed to an agent with only some boards, until it is one of them", async () => {
  const { brand } = await fill();
  const areaId = await idOf(area);

  await asAgent(ada, [board.id], async () => {
    await expect(open(ada)).rejects.toThrow("Settings, under Agents");
    await expect(
      tabs.getPage({ pagePublicId: brand, userId: ada.id }),
    ).rejects.toThrow("not found");
    await expect(
      pages.getPlace({ pagePublicId: brand, userId: ada.id }),
    ).rejects.toThrow("not found");
  });
  await asAgent(ada, [areaId], async () => {
    expect(await tree()).toHaveLength(5);
    await tabs.createPage({
      boardPublicId: area,
      name: "By an agent",
      parentPage: brand,
      userId: ada.id,
    });
  });
  expect(await tree()).toContain(".By an agent");
});
