import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { beforeAll, describe, expect, it } from "vitest";

import {
  boardLabels,
  boards,
  cardAttachments,
  cards,
  checklistItems,
  checklists,
  labels,
  lists,
  users,
  workspaceMemberPermissions,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { PageUpkeepService } from "../../page-upkeep/page-upkeep.service.js";
import { QuestionService } from "../../question/question.service.js";
import { AgentGuideService } from "../agent-guide.service.js";

// Runs against the test database with real permission checks.

const service = new AgentGuideService(
  new QuestionService(new BoardTabService()),
  new PageUpkeepService(new BoardTabService()),
);
const suffix = crypto.randomUUID().slice(0, 8);

async function addUser(name: string) {
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    name,
    email: `${name.toLowerCase()}-${suffix}@example.com`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

async function addWorkspace(name: string, createdBy: string) {
  const publicId = generateUID();
  const [row] = await db
    .insert(workspaces)
    .values({
      publicId,
      name,
      slug: `${name.toLowerCase()}-${suffix}`,
      createdBy,
      createdAt: new Date(),
    })
    .returning({ id: workspaces.id });
  if (!row) throw new Error("Expected a row");
  return { id: row.id, publicId, slug: `${name.toLowerCase()}-${suffix}` };
}

const join = (workspaceId: number, userId: string, role: "admin" | "member") =>
  db.insert(workspaceMembers).values({
    publicId: generateUID(),
    email: `${userId}@example.com`,
    userId,
    workspaceId,
    createdBy: userId,
    role,
    status: "active",
  });

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

/** One of everything a workspace can hold, as public IDs. */
async function fill(workspaceId: number, createdBy: string) {
  const row = () => ({ publicId: generateUID(), createdBy });
  const board = first(
    await db
      .insert(boards)
      .values({ ...row(), name: "Board", slug: generateUID(), workspaceId })
      .returning(),
  );
  const list = first(
    await db
      .insert(lists)
      .values({ ...row(), name: "List", index: 0, boardId: board.id })
      .returning(),
  );
  const card = first(
    await db
      .insert(cards)
      .values({ ...row(), title: "Card", index: 0, listId: list.id })
      .returning(),
  );
  const checklist = first(
    await db
      .insert(checklists)
      .values({ ...row(), name: "Checklist", cardId: card.id })
      .returning(),
  );
  const rest = await Promise.all([
    db
      .insert(checklistItems)
      .values({ ...row(), title: "Item", checklistId: checklist.id })
      .returning(),
    db
      .insert(labels)
      .values({ ...row(), name: "Label", boardId: board.id })
      .returning(),
    db
      .insert(boardLabels)
      .values({ ...row(), name: "Kind", workspaceId })
      .returning(),
    db
      .insert(cardAttachments)
      .values({
        ...row(),
        cardId: card.id,
        filename: "a.txt",
        originalFilename: "a.txt",
        contentType: "text/plain",
        size: 1,
        s3Key: generateUID(),
      })
      .returning(),
  ]);
  return [board, list, card, checklist, ...rest.flat()].map(
    ({ publicId }) => publicId,
  );
}

let admin: string;
let member: string;
let stranger: string;
let shared: Awaited<ReturnType<typeof addWorkspace>>;
let hidden: Awaited<ReturnType<typeof addWorkspace>>;

beforeAll(async () => {
  admin = await addUser("Admin");
  member = await addUser("Member");
  stranger = await addUser("Stranger");
  shared = await addWorkspace("Shared", admin);
  hidden = await addWorkspace("Hidden", admin);
  await join(shared.id, admin, "admin");
  await join(shared.id, member, "member");
  await join(hidden.id, admin, "admin");
});

describe("AgentGuideService (database)", () => {
  it("lets admins write a workspace's guide and members only read it", async () => {
    const workspacePublicId = shared.publicId;
    const saved = await service.saveForWorkspace({
      workspacePublicId,
      content: "  Inbox is for new requests.  ",
      userId: admin,
    });
    expect(saved.content).toBe("Inbox is for new requests.");

    const read = await service.getForWorkspace({
      workspacePublicId,
      userId: member,
    });
    expect(read).toMatchObject({
      content: "Inbox is for new requests.",
      canEdit: false,
    });
    await expect(
      service.saveForWorkspace({
        workspacePublicId,
        content: "Mine now",
        userId: member,
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.getForWorkspace({ workspacePublicId, userId: stranger }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("keeps every version, and adds none when nothing changed", async () => {
    const save = (content: string) =>
      service.saveForWorkspace({
        workspacePublicId: hidden.publicId,
        content,
        userId: admin,
      });
    await save("One");
    await save("Two");
    await save(" Two ");
    const { versions } = await save("");
    expect(versions.map((version) => version.content)).toEqual([
      "",
      "Two",
      "One",
    ]);
    expect(versions[0]?.savedBy).toBe("Admin");
    await save("Secret plans");
  });

  it("keeps a person's instructions to themselves", async () => {
    await service.saveForUser({ content: "Ask me first.", userId: admin });
    expect((await service.getForUser(member)).content).toBe("");
    expect(
      (await service.orientation({ userId: admin, workspace: shared.slug }))
        .text,
    ).toContain("Ask me first.");
    expect(
      (await service.orientation({ userId: member, workspace: shared.slug }))
        .text,
    ).not.toContain("Ask me first.");
  });

  it("shows a workspace's guide and what the role there cannot do", async () => {
    const { text } = await service.orientation({
      userId: member,
      workspace: "SHARED",
    });
    expect(text).toContain("Inbox is for new requests.");
    expect(text).toContain("- change workspace settings");
    expect(text).not.toContain("- create cards");
  });

  it("hides a workspace from a member denied the right to view it", async () => {
    const denied = await addUser("Denied");
    const [row] = await join(shared.id, denied, "member").returning({
      id: workspaceMembers.id,
    });
    if (!row) throw new Error("Expected a row");
    const see = () =>
      service.orientation({ userId: denied, workspace: shared.slug });
    expect((await see()).text).toContain("Inbox is for new requests.");

    await db.insert(workspaceMemberPermissions).values({
      workspaceMemberId: row.id,
      permission: "workspace:view",
      granted: false,
    });
    await expect(see()).rejects.toThrow(
      new NotFoundException("Workspace not found"),
    );
    expect((await service.orientation({ userId: denied })).text).not.toContain(
      shared.slug,
    );
  });

  it("never says that a workspace someone is not in exists", async () => {
    const { text } = await service.orientation({ userId: member });
    expect(text).toContain(shared.slug);
    expect(text).not.toContain("Hidden");
    for (const workspace of [hidden.publicId, hidden.slug, "Hidden", "Nope"])
      await expect(
        service.orientation({ userId: member, workspace }),
      ).rejects.toThrow(new NotFoundException("Workspace not found"));
  });

  it("says which workspace's guide it included, if any", async () => {
    const included = async (workspace?: string) =>
      (await service.orientation({ userId: member, workspace })).workspace;
    expect(await included()).toBeNull();
    expect(await included(shared.slug)).toEqual({ publicId: shared.publicId });
  });

  it("finds the workspace that anything is in", async () => {
    const { publicId, slug } = shared;
    for (const id of [publicId, ...(await fill(shared.id, admin))])
      expect(
        await service.workspacesOf({ userId: member, publicIds: [id] }),
      ).toEqual({ results: [{ publicId, slug, name: "Shared" }] });
  });

  it("finds each workspace once, and only those someone may view", async () => {
    const publicIds = [
      ...(await fill(shared.id, admin)),
      ...(await fill(hidden.id, admin)),
      "nosuchthing1",
    ];
    const found = async (userId: string) =>
      (await service.workspacesOf({ userId, publicIds })).results
        .map(({ name }) => name)
        .sort();
    expect(await found(admin)).toEqual(["Hidden", "Shared"]);
    expect(await found(member)).toEqual(["Shared"]);
    expect(await found(stranger)).toEqual([]);
  });
});
