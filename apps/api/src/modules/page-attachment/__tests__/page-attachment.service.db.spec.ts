import { Readable } from "node:stream";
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
import {
  agentConnections,
  agents,
  users,
  workspaceMemberPermissions,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import * as sharedUtils from "@kan/shared/utils";

import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { PagesAreaService } from "../../pages-area/pages-area.service.js";
import { QuestionService } from "../../question/question.service.js";
import { PageAttachmentService } from "../page-attachment.service.js";

// Runs against the test database with real permission checks. Only the file
// store is made up.

const tabs = new BoardTabService();
const files = new PageAttachmentService(tabs);
const questions = new QuestionService(tabs);
const boardService = new BoardService();
const pagesArea = new PagesAreaService();
const uid = sharedUtils.generateUID;

interface Person {
  id: string;
  member: string;
  memberId: number;
}
let ada: Person; // admin
let max: Person; // may write
let sam: Person; // may only read
let eve: string; // in no workspace
let bo: CurrentAgent; // Ada's, and may not delete
let workspacePublicId: string;
let boardPublicId: string;
let page: string;
let deleted: string[];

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

beforeAll(async () => {
  workspacePublicId = uid();
  const workspaceId = first(
    await db
      .insert(workspaces)
      .values({
        publicId: workspacePublicId,
        name: "Files",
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
        .returning(),
    );
    if (no)
      await db.insert(workspaceMemberPermissions).values({
        workspaceMemberId: member.id,
        permission: no,
        granted: false,
      });
    return { id, member: member.publicId, memberId: member.id };
  };
  ada = await join("Ada", "admin");
  max = await join("Max", "member");
  sam = await join("Sam", "member", "card:edit");
  eve = await addUser("Eve");

  const agent = first(
    await db
      .insert(agents)
      .values({
        publicId: uid(),
        userId: ada.id,
        name: "Bo",
        otherWorkspaces: "all",
      })
      .returning({ id: agents.id }),
  );
  const connection = first(
    await db
      .insert(agentConnections)
      .values({
        publicId: uid(),
        agentId: agent.id,
        tool: "other",
        profile: "bo",
      })
      .returning({ id: agentConnections.id }),
  );
  bo = {
    userId: ada.id,
    agentId: agent.id,
    connectionId: connection.id,
    name: "Bo",
    tool: "other",
    otherWorkspaces: "all",
    workspaces: new Map(),
    boardIds: new Set(),
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
  };
});

beforeEach(async () => {
  deleted = [];
  vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "bucket");
  vi.spyOn(sharedUtils, "uploadObject").mockResolvedValue(undefined);
  vi.spyOn(sharedUtils, "deleteObject").mockImplementation((_bucket, key) => {
    deleted.push(key);
    return Promise.resolve();
  });
  vi.spyOn(sharedUtils, "generateCoverUrl").mockImplementation((key) =>
    Promise.resolve(`show:${key}`),
  );
  vi.spyOn(sharedUtils, "generateAttachmentUrl").mockImplementation((key) =>
    Promise.resolve(`save:${key}`),
  );
  // A template is open to all its workspace, so nobody has to be put on it.
  boardPublicId = (
    await boardService.create({
      name: `Board ${uid()}`,
      workspacePublicId,
      lists: [],
      labels: [],
      type: "template",
      userId: ada.id,
    })
  ).publicId;
  page = (
    await tabs.createPage({ boardPublicId, name: "Plan", userId: ada.id })
  ).publicId;
});

afterEach(() => {
  setAgentReader(() => undefined);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const newFile = (filename = "Lease 2027.pdf") => ({
  body: Readable.from(["%PDF"]),
  filename,
  contentType: "application/pdf",
  size: 4,
});
const add = (userId = max.id, filename?: string, pagePublicId = page) =>
  files.upload({ ...newFile(filename), pagePublicId, userId });
const list = async (userId = max.id) =>
  (await files.getForPage({ pagePublicId: page, userId })).results;
const remove = (attachmentPublicId: string, userId: string) =>
  files.delete({ attachmentPublicId, userId });
const ask = (people = [sam.member]) =>
  questions.ask({
    kind: "write",
    title: "Can you send me the lease?",
    people,
    pagePublicId: page,
    userId: ada.id,
  });

describe("files on a page", () => {
  it("are there for everyone who can open it, and for nobody else", async () => {
    const { publicId } = await add();
    await add(ada.id, "Photo.png");

    const seen = await list(sam.id);
    expect(seen.map((file) => file.originalFilename)).toEqual([
      "Lease 2027.pdf",
      "Photo.png",
    ]);
    expect(seen[0]).toMatchObject({
      publicId,
      size: 4,
      addedBy: { name: "Max", agent: null },
      canDelete: false,
    });
    expect(seen[0]?.url).toMatch(
      new RegExp(`^show:${workspacePublicId}/pages/${page}/.*-Lease_2027.pdf$`),
    );
    expect(JSON.stringify(seen)).not.toContain("s3Key");
    await expect(list(eve)).rejects.toThrow();
    expect(
      (await tabs.getPage({ pagePublicId: page, userId: max.id }))
        .attachmentCount,
    ).toBe(2);
  });

  it("are only added by who may write on it", async () => {
    await expect(add(sam.id)).rejects.toMatchObject({ status: 403 });
    await expect(add(eve)).rejects.toThrow();
    expect(sharedUtils.uploadObject).not.toHaveBeenCalled();
    expect(await list()).toEqual([]);
  });

  it("keep who added them when it was an agent, which can't delete", async () => {
    setAgentReader(() => bo);
    const { publicId } = await add(ada.id);
    expect(await list(ada.id)).toMatchObject([
      { addedBy: { name: "Ada", agent: { name: "Bo" } }, canDelete: false },
    ]);
    await expect(remove(publicId, ada.id)).rejects.toMatchObject({
      status: 403,
    });
    expect(deleted).toEqual([]);
  });

  it("go for good, from the file store too", async () => {
    const { publicId } = await add();
    await expect(remove(publicId, sam.id)).rejects.toMatchObject({
      status: 403,
    });
    expect(deleted).toEqual([]);

    expect((await list())[0]?.canDelete).toBe(true);
    await remove(publicId, max.id);
    expect(deleted).toHaveLength(1);
    expect(await list()).toEqual([]);
    await expect(remove(publicId, max.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("stay while a page is removed, and go when it is deleted", async () => {
    await add();
    const on = { boardPublicId, userId: ada.id };
    await tabs.removeTab({ ...on, tab: page });
    expect(deleted).toEqual([]);
    await tabs.deleteRemovedPage({ ...on, pagePublicId: page });
    expect(deleted).toHaveLength(1);
  });
});

describe("files on pages deleted together", () => {
  it("all go from the file store, unless that right was taken away", async () => {
    const { boardPublicId: area } = await pagesArea.open({
      workspacePublicId,
      userId: ada.id,
    });
    const on = { boardPublicId: area, userId: ada.id };
    const top = (await tabs.createPage({ ...on, name: "Top" })).publicId;
    const under = (
      await tabs.createPage({ ...on, name: "Under", parentPage: top })
    ).publicId;
    await add(ada.id, "Top.pdf", top);
    await add(ada.id, "Under.pdf", under);
    await tabs.removeTab({ ...on, tab: top });
    const deleteTop = () =>
      tabs.deleteRemovedPage({ ...on, pagePublicId: top });

    const revoked = first(
      await db
        .insert(workspaceMemberPermissions)
        .values({
          workspaceMemberId: ada.memberId,
          permission: "card:delete",
          granted: false,
        })
        .returning({ id: workspaceMemberPermissions.id }),
    );
    await expect(deleteTop()).rejects.toMatchObject({ status: 403 });
    expect(deleted).toEqual([]);

    await db
      .delete(workspaceMemberPermissions)
      .where(eq(workspaceMemberPermissions.id, revoked.id));
    await deleteTop();
    expect(deleted).toHaveLength(2);
    expect(deleted.join()).toMatch(/Top\.pdf/);
    expect(deleted.join()).toMatch(/Under\.pdf/);
  });
});

describe("files with an answer", () => {
  const answer = (
    question: { publicId: string; revision: number },
    attachments: string[],
    userId = sam.id,
  ) =>
    questions.respond({
      questionPublicId: question.publicId,
      revision: question.revision,
      response: { type: "answer", attachments },
      userId,
    });
  const addFor = (questionPublicId: string, userId = sam.id) =>
    files.uploadForAnswer({ ...newFile(), questionPublicId, userId });

  it("can come from whoever was asked, who may not write there", async () => {
    const question = await ask();
    const { publicId } = await addFor(question.publicId);
    const attachments = [{ publicId, name: "Lease 2027.pdf" }];

    // The file is the whole answer.
    expect(await answer(question, [publicId])).toMatchObject({
      status: "answered",
      answer: { attachments },
    });
    expect(await list()).toMatchObject([{ publicId }]);
    expect(
      (
        await questions.getDecisions({
          workspacePublicId,
          q: "lease 2027",
          userId: ada.id,
        })
      ).results,
    ).toMatchObject([{ answer: { attachments } }]);
  });

  it("are refused from anybody else, or once it is withdrawn", async () => {
    const question = await ask();
    await expect(addFor(question.publicId, max.id)).rejects.toMatchObject({
      status: 403,
    });
    await questions.addNote({
      questionPublicId: question.publicId,
      type: "withdrawn",
      userId: ada.id,
    });
    await expect(addFor(question.publicId)).rejects.toMatchObject({
      status: 403,
    });
    expect(await list()).toEqual([]);
  });

  it("have to be on the same page, and stay when the answer changes", async () => {
    const other = (
      await tabs.createPage({ boardPublicId, name: "Other", userId: ada.id })
    ).publicId;
    const elsewhere = await add(ada.id, "Secret.pdf", other);
    const question = await ask([sam.member, max.member]);
    await expect(answer(question, [elsewhere.publicId])).rejects.toMatchObject({
      status: 400,
    });
    // Still nothing in it.
    await expect(answer(question, [])).rejects.toMatchObject({ status: 400 });

    const { publicId } = await addFor(question.publicId);
    await answer(question, [publicId]);
    expect(await answer(question, [publicId, publicId])).toMatchObject({
      answer: { attachments: [{ publicId }] },
    });
  });
});
