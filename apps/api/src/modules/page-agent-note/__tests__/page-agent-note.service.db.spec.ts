import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { CurrentAgent } from "@kan/db/agent-context";
import { setAgentReader } from "@kan/db/agent-context";
import {
  agentConnections,
  agents,
  users,
  workspaceMemberPermissions,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID as uid } from "@kan/shared/utils";

import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { PageAgentNoteService } from "../page-agent-note.service.js";

// Runs against the test database with real permission checks.

const tabs = new BoardTabService();
const notes = new PageAgentNoteService(tabs);
const boardService = new BoardService();

let ada: string; // admin
let max: string; // may write
let sam: string; // may only read
let eve: string; // in no workspace
let bo: CurrentAgent; // Ada's, and may not delete
let boOnPhone: CurrentAgent; // The same one, through another tool
let kit: CurrentAgent; // Max's
let sid: CurrentAgent; // Sam's
let workspacePublicId: string;
let workspaceId: number;
let boardPublicId: string;
let page: string;

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

const addUser = async (name: string) => {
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
};

const connect = async (agentId: number, tool: "other" | "codex") =>
  first(
    await db
      .insert(agentConnections)
      .values({ publicId: uid(), agentId, tool, profile: uid() })
      .returning({ id: agentConnections.id }),
  ).id;

const addAgent = async (userId: string, name: string) => {
  const agentId = first(
    await db
      .insert(agents)
      .values({ publicId: uid(), userId, name, otherWorkspaces: "all" })
      .returning({ id: agents.id }),
  ).id;
  const agent: CurrentAgent = {
    userId,
    agentId,
    connectionId: await connect(agentId, "other"),
    name,
    tool: "other",
    otherWorkspaces: "all",
    workspaces: new Map(),
    boardIds: new Set(),
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
  };
  return agent;
};

beforeAll(async () => {
  workspacePublicId = uid();
  workspaceId = first(
    await db
      .insert(workspaces)
      .values({
        publicId: workspacePublicId,
        name: "Notes",
        slug: uid(),
        createdAt: new Date(),
      })
      .returning({ id: workspaces.id }),
  ).id;
  const join = async (name: string, role: "admin" | "member", no?: string) => {
    const id = await addUser(name);
    const member = first(
      await db
        .insert(workspaceMembers)
        .values({
          publicId: uid(),
          email: `${id}@example.com`,
          userId: id,
          workspaceId,
          createdBy: id,
          role,
          status: "active",
        })
        .returning({ id: workspaceMembers.id }),
    );
    if (no)
      await db.insert(workspaceMemberPermissions).values({
        workspaceMemberId: member.id,
        permission: no,
        granted: false,
      });
    return id;
  };
  ada = await join("Ada", "admin");
  max = await join("Max", "member");
  sam = await join("Sam", "member", "card:edit");
  eve = await addUser("Eve");

  bo = await addAgent(ada, "Bo");
  boOnPhone = {
    ...bo,
    tool: "codex",
    connectionId: await connect(bo.agentId, "codex"),
  };
  kit = await addAgent(max, "Kit");
  sid = await addAgent(sam, "Sid");
});

beforeEach(async () => {
  // A template is open to all its workspace, so nobody has to be put on it.
  boardPublicId = (
    await boardService.create({
      name: `Board ${uid()}`,
      workspacePublicId,
      lists: [],
      labels: [],
      type: "template",
      userId: ada,
    })
  ).publicId;
  page = (
    await tabs.createPage({
      boardPublicId,
      name: "Prices",
      content: "Paper is $4",
      userId: ada,
    })
  ).publicId;
});

afterEach(() => {
  setAgentReader(() => undefined);
  vi.restoreAllMocks();
});

/** Does it as this agent, or as a person in person. */
const as = async <T>(
  who: CurrentAgent | string,
  run: (userId: string) => Promise<T>,
) => {
  const agent = typeof who === "string" ? undefined : who;
  setAgentReader(() => agent);
  try {
    return await run(typeof who === "string" ? who : who.userId);
  } finally {
    setAgentReader(() => undefined);
  }
};
const save = (
  who: CurrentAgent | string,
  content: string,
  basedOn: string | null = null,
) =>
  as(who, (userId) =>
    notes.saveNote({ pagePublicId: page, content, basedOn, userId }),
  );
const remove = (
  who: CurrentAgent | string,
  notePublicId: string,
  pagePublicId = page,
) => as(who, (userId) => notes.delete({ pagePublicId, notePublicId, userId }));
const read = (who: CurrentAgent | string, pagePublicId = page) =>
  as(who, (userId) => tabs.getPage({ pagePublicId, userId }));
const seen = async (who: CurrentAgent | string) =>
  (await read(who)).agentNotes.map(({ content }) => content);

describe("notes for agents on a page", () => {
  it("come with the page for everyone who can open it, apart from its text", async () => {
    await save(bo, "From the supplier's list of March");
    await save(kit, "Check again in June");

    const shown = await read(sam);
    expect(shown.content).toBe("Paper is $4");
    expect(shown.agentNotes).toMatchObject([
      {
        content: "Check again in June",
        savedBy: { name: "Max", agent: { name: "Kit" } },
        isYours: false,
      },
      {
        content: "From the supplier's list of March",
        savedBy: { name: "Ada", agent: { name: "Bo" } },
        isYours: false,
      },
    ]);
    expect(Object.keys(shown.agentNotes[0] ?? {}).sort()).toEqual([
      "content",
      "isYours",
      "publicId",
      "savedAt",
      "savedBy",
    ]);
    expect((await read(bo)).agentNotes.map(({ isYours }) => isYours)).toEqual([
      false,
      true,
    ]);
    expect(await seen(sid)).toHaveLength(2);
    await expect(read(eve)).rejects.toThrow();
  });

  it("are only written by agents that may write on the page", async () => {
    await expect(save(sid, "Hi")).rejects.toMatchObject({ status: 403 });
    await expect(save(eve, "Hi")).rejects.toThrow();
    // People have the page itself.
    await expect(save(ada, "Hi")).rejects.toMatchObject({ status: 403 });
    expect(await seen(ada)).toEqual([]);
  });

  it("stay out of reach of an agent that can't open the board", async () => {
    await save(kit, "Check again in June");
    const elsewhere: CurrentAgent = {
      ...bo,
      workspaces: new Map([[workspaceId, "boards"]]),
    };
    await expect(read(elsewhere)).rejects.toThrow();
    await expect(save(elsewhere, "Hi")).rejects.toThrow();
  });

  it("are one for each agent, whichever tool it uses", async () => {
    const one = await save(bo, "One");
    const two = await save(boOnPhone, "Two", one.publicId);
    expect(two).toMatchObject({ content: "Two", isYours: true });
    expect(two.publicId).not.toBe(one.publicId);
    expect(await seen(ada)).toEqual(["Two"]);
  });

  it("aren't replaced by someone who didn't read the last one", async () => {
    const changed = { status: 409 };
    const one = await save(bo, "One");
    await expect(save(boOnPhone, "Two")).rejects.toMatchObject(changed);
    await save(bo, "Two", one.publicId);
    await expect(save(boOnPhone, "Three", one.publicId)).rejects.toMatchObject(
      changed,
    );
    // Nor is another agent's, by giving its ID.
    const other = await save(kit, "Mine");
    await expect(save(bo, "Yours", other.publicId)).rejects.toMatchObject(
      changed,
    );
    expect(await seen(ada)).toEqual(["Mine", "Two"]);
  });

  it("can't both be the first when they come at once", async () => {
    const both = await Promise.allSettled([
      save(bo, "One"),
      as(bo, (userId) =>
        notes.saveNote({
          pagePublicId: page,
          content: "Two",
          basedOn: null,
          userId,
        }),
      ),
    ]);
    expect(both.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await seen(ada)).toHaveLength(1);
  });

  it("are deleted by the agent itself, and not by another", async () => {
    const note = await save(bo, "One");
    await expect(remove(kit, note.publicId)).rejects.toMatchObject({
      status: 403,
    });
    // Not even by another one of the same person.
    const second = await addAgent(ada, "Second");
    await expect(remove(second, note.publicId)).rejects.toMatchObject({
      status: 403,
    });
    expect(await seen(ada)).toEqual(["One"]);

    await remove(bo, note.publicId);
    expect(await seen(ada)).toEqual([]);
    await expect(remove(bo, note.publicId)).rejects.toMatchObject({
      status: 404,
    });
    // And it can start over.
    await save(bo, "Two");
    expect(await seen(ada)).toEqual(["Two"]);
  });

  it("are deleted by people who may write on the page", async () => {
    const note = await save(bo, "One");
    await expect(remove(sam, note.publicId)).rejects.toMatchObject({
      status: 403,
    });
    await expect(remove(eve, note.publicId)).rejects.toThrow();
    expect(await seen(ada)).toEqual(["One"]);
    await remove(max, note.publicId);
    expect(await seen(ada)).toEqual([]);
  });

  it("aren't deleted once they say something else, or by way of another page", async () => {
    const note = await save(bo, "One");
    const other = (
      await tabs.createPage({ boardPublicId, name: "Other", userId: ada })
    ).publicId;
    await expect(remove(ada, note.publicId, other)).rejects.toMatchObject({
      status: 404,
    });
    await save(bo, "Two", note.publicId);
    await expect(remove(ada, note.publicId)).rejects.toMatchObject({
      status: 404,
    });
    expect(await seen(ada)).toEqual(["Two"]);
  });

  it("can't hold a question, which nobody would see there", async () => {
    await expect(
      save(bo, "Ask:\n\n```question\nabcdefghijkl\n```"),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("stay when the page is saved, and aren't in its history or a copy", async () => {
    await save(bo, "One");
    const before = await read(max);
    const after = await as(max, (userId) =>
      tabs.savePage({
        pagePublicId: page,
        content: "Paper is $5",
        basedOn: before.version?.publicId ?? null,
        userId,
      }),
    );
    expect(after.agentNotes).toHaveLength(1);
    const versions = await tabs.getPageVersions({
      pagePublicId: page,
      userId: max,
    });
    expect(JSON.stringify(versions)).not.toContain("One");
    const copy = await tabs.createPage({
      boardPublicId,
      name: "Copy",
      copyOf: page,
      userId: ada,
    });
    expect(copy).toMatchObject({ content: "Paper is $5", agentNotes: [] });
  });

  it("come back with a removed page", async () => {
    await save(bo, "One");
    const on = { boardPublicId, tab: page, userId: ada };
    await tabs.removeTab(on);
    await expect(read(ada)).rejects.toMatchObject({ status: 404 });
    await tabs.restoreTab(on);
    expect(await seen(ada)).toEqual(["One"]);
  });

  it("aren't shown to visitors of a public board", async () => {
    const open = await boardService.create({
      name: "Open",
      workspacePublicId,
      lists: [],
      labels: [],
      type: "regular",
      userId: ada,
    });
    page = (
      await tabs.createPage({
        boardPublicId: open.publicId,
        name: "Prices",
        content: "Paper is $4",
        userId: ada,
      })
    ).publicId;
    await save(bo, "Only for agents");
    await tabs.updateTab({
      boardPublicId: open.publicId,
      tab: page,
      isPublic: true,
      userId: ada,
    });
    await boardService.update({
      boardPublicId: open.publicId,
      visibility: "public",
      userId: ada,
    });
    const workspace = await db.query.workspaces.findFirst({
      columns: { slug: true },
      where: (table, { eq }) => eq(table.publicId, workspacePublicId),
    });
    const { slug } = await boardService.byId({
      boardPublicId: open.publicId,
      userId: ada,
      cardView: "summary",
    });
    const visited = JSON.stringify(
      await boardService.bySlug({
        workspaceSlug: workspace?.slug ?? "",
        boardSlug: slug,
      }),
    );
    expect(visited).toContain("Paper is $4");
    expect(visited).not.toContain("Only for agents");
  });
});
