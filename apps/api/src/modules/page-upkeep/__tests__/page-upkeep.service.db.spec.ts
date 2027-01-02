import { eq } from "drizzle-orm";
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
import * as pageAttachmentRepo from "@kan/db/repository/pageAttachment.repo";
import {
  agentConnections,
  agents,
  boardTabs,
  pageUpkeeps,
  pageVersions,
  users,
  workspaceMemberPermissions,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID as uid } from "@kan/shared/utils";
import * as sharedUtils from "@kan/shared/utils";
import { widgetBlock, widgetsIn } from "@kan/shared/widgets";

import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { QuestionService } from "../../question/question.service.js";
import { PageUpkeepService } from "../page-upkeep.service.js";

// Runs against the test database with real permission checks.

const tabs = new BoardTabService();
const upkeep = new PageUpkeepService(tabs);
const questions = new QuestionService(tabs);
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

const figures = (value: number) => ({
  type: "numbers",
  name: "week",
  items: [{ label: "Messages", value }],
});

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
        name: "Upkeep",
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
      name: "Support",
      content: `# Support\n\n${widgetBlock(figures(12))}\n\nMore below`,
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

const read = (who: CurrentAgent | string = ada) =>
  as(who, (userId) => tabs.getPage({ pagePublicId: page, userId }));
const write = async (who: CurrentAgent | string, content: string) => {
  const { version } = await read();
  return as(who, (userId) =>
    tabs.savePage({
      pagePublicId: page,
      content,
      basedOn: version?.publicId ?? null,
      userId,
    }),
  );
};
const change = (
  who: CurrentAgent | string,
  part: Record<string, unknown>,
  name = "week",
) =>
  as(who, (userId) =>
    tabs.changeWidget({ pagePublicId: page, name, change: part, userId }),
  );
const keep = (
  who: CurrentAgent | string,
  more: { until?: string; every?: "month"; day?: number } = {},
) =>
  as(who, (userId) =>
    upkeep.keep({
      pagePublicId: page,
      every: "day",
      day: 3,
      time: "09:00",
      timeZone: "UTC",
      until: null,
      job: "Count the messages",
      ...more,
      userId,
    }),
  );
const mine = (who: CurrentAgent | string) =>
  as(who, (userId) => upkeep.getMine(userId)).then(({ results }) =>
    results.filter((kept) => kept.page.publicId === page),
  );
const tabId = async () =>
  first(await db.select().from(boardTabs).where(eq(boardTabs.publicId, page)))
    .id;
const addFile = async () =>
  pageAttachmentRepo.create(db, {
    tabId: await tabId(),
    originalFilename: "a.png",
    contentType: "image/png",
    size: 1,
    s3Key: uid(),
    createdBy: ada,
  });
const longAgo = async () =>
  db
    .update(pageUpkeeps)
    .set({ doneAt: new Date("2020-01-01") })
    .where(eq(pageUpkeeps.tabId, await tabId()));

describe("a page's widgets", () => {
  it("are checked before an agent's text is saved", async () => {
    const broken = widgetBlock({ type: "chart", kind: "pie" });
    await expect(write(bo, broken)).rejects.toMatchObject({
      status: 400,
      message: expect.stringMatching(/^Nothing was saved\. Widget 1: kind/),
    });
    await expect(
      as(bo, (userId) =>
        tabs.createPage({
          boardPublicId,
          name: "New",
          content: broken,
          userId,
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });
    // A person sees it on the page, and may be in the middle of typing.
    await write(ada, broken);
    // And it isn't the agent's to repair.
    await write(bo, `${broken}\n\nMore`);
  });

  it("can only show files that are on the page", async () => {
    const show = (file: string) =>
      widgetBlock({ type: "pictures", items: [{ file }] });
    await expect(write(bo, show("aaaaaaaaaaaa"))).rejects.toMatchObject({
      message: expect.stringContaining("no file aaaaaaaaaaaa on this page"),
    });
    const file = await addFile();
    await write(bo, show(file));
    // The file stays behind when the page is copied.
    const copy = await as(ada, (userId) =>
      tabs.createPage({ boardPublicId, name: "Copy", copyOf: page, userId }),
    );
    expect(copy.content).toBe("");
  });

  it("can be changed one at a time", async () => {
    await change(bo, { items: [{ label: "Messages", value: 15 }] });
    const { content } = await read();
    expect(widgetsIn(content)).toEqual([figures(15)]);
    expect(content).toMatch(/^# Support[^]*More below$/);

    await expect(change(bo, { items: [] })).rejects.toMatchObject({
      status: 400,
    });
    await expect(change(bo, {}, "month")).rejects.toMatchObject({
      status: 404,
      message: expect.stringContaining("There are: week"),
    });
    await expect(change(sid, { note: "Hi" })).rejects.toMatchObject({
      status: 403,
    });
  });

  it("don't fill the history when one agent brings them up to date", async () => {
    const versions = async () =>
      db
        .select()
        .from(pageVersions)
        .where(eq(pageVersions.tabId, await tabId()));
    await change(bo, { note: "One" });
    await change(bo, { note: "Two" });
    expect(await versions()).toHaveLength(2);
    await change(boOnPhone, { note: "Three" });
    expect(await versions()).toHaveLength(3);

    // What it wrote itself can always be found again.
    const { content } = await read();
    await write(bo, `${content}\n\nAll of it`);
    await change(bo, { note: "Four" });
    expect(await versions()).toHaveLength(5);
  });
});

describe("keeping a page up to date", () => {
  it("is said by an agent and shown to people", async () => {
    await expect(keep(ada)).rejects.toMatchObject({ status: 403 });
    await expect(keep(sid)).rejects.toMatchObject({ status: 403 });
    await keep(bo);
    expect((await read()).upkeep).toMatchObject({
      every: "day",
      day: null,
      agent: { name: "Bo" },
      worksFor: "Ada",
      isYours: false,
    });
    expect((await read(boOnPhone)).upkeep?.isYours).toBe(true);
    await expect(keep(kit)).rejects.toMatchObject({ status: 409 });
    await expect(
      as(eve, (userId) => tabs.getPage({ pagePublicId: page, userId })),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("is due until the agent saves, changes or checks the page", async () => {
    await keep(bo);
    expect(await mine(bo)).toMatchObject([{ isDue: false }]);
    for (const done of [
      () => write(bo, "New"),
      () =>
        as(boOnPhone, (userId) =>
          upkeep.markDone({ pagePublicId: page, userId }),
        ),
    ]) {
      await longAgo();
      expect(await mine(bo)).toMatchObject([
        { isDue: true, job: "Count the messages", page: { publicId: page } },
      ]);
      await write(ada, uid());
      await write(kit, uid());
      expect(await mine(bo)).toMatchObject([{ isDue: true }]);
      await done();
      expect(await mine(bo)).toMatchObject([{ isDue: false }]);
    }
    expect(await mine(kit)).toEqual([]);
    expect(await mine(ada)).toEqual([]);
  });

  it("ends by itself, when stopped, and with the page", async () => {
    await keep(bo, { until: "2020-01-01" });
    expect(await mine(bo)).toEqual([]);
    expect((await read()).upkeep?.dueAt).toBeNull();

    await keep(bo);
    const stop = (who: CurrentAgent | string) =>
      as(who, (userId) => upkeep.stop({ pagePublicId: page, userId }));
    await expect(stop(kit)).rejects.toMatchObject({ status: 403 });
    await stop(max);
    expect((await read()).upkeep).toBeNull();
    await expect(stop(max)).rejects.toMatchObject({ status: 404 });

    await keep(kit);
    await as(ada, (userId) =>
      tabs.removeTab({ boardPublicId, tab: page, userId }),
    );
    expect(await mine(kit)).toEqual([]);
  });

  it("can be taken over from an agent that was deleted", async () => {
    const gone = await addAgent(ada, "Gone");
    await keep(gone);
    await db
      .update(agents)
      .set({ deletedAt: new Date() })
      .where(eq(agents.id, gone.agentId));
    expect((await read()).upkeep?.agent).toBeNull();
    await longAgo();
    await keep(kit);
    expect((await read()).upkeep?.agent).toEqual({ name: "Kit" });
    expect(await mine(kit)).toMatchObject([{ isDue: false }]);
  });

  it("doesn't get more time by saying the same again", async () => {
    await keep(bo);
    await longAgo();
    await keep(bo);
    expect(await mine(bo)).toMatchObject([{ isDue: true }]);
    await keep(bo, { every: "month", day: 1 });
    expect(await mine(bo)).toMatchObject([{ isDue: false }]);
  });
});

describe("pictures to choose from", () => {
  const ask = (image: string) =>
    as(bo, (userId) =>
      questions.ask({
        pagePublicId: page,
        kind: "choose",
        title: "Which one?",
        reason: "The first is calmer",
        next: "I use it",
        options: [
          { label: "One", image, isSuggested: true },
          { label: "Two", image: "https://example.com/two.png" },
        ],
        userId,
      }),
    );

  it("can be files on the page", async () => {
    await expect(ask("aaaaaaaaaaaa")).rejects.toMatchObject({ status: 400 });
    const file = await addFile();
    vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "files");
    vi.spyOn(sharedUtils, "generateCoverUrl").mockImplementation((key) =>
      Promise.resolve(`show:${key}`),
    );
    const { options } = await ask(file);
    expect(options).toMatchObject([
      { image: file, imageUrl: expect.stringMatching(/^show:/) },
      { imageUrl: "https://example.com/two.png" },
    ]);
  });
});
