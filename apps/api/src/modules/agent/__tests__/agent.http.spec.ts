import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { and, eq } from "drizzle-orm";
import { ZodValidationPipe } from "nestjs-zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AgentTool } from "@kan/db/schema";
import { currentAgent } from "@kan/db/agent-context";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import {
  agentConnections,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { UpdateAgentDto } from "../dto/agent.dto.js";
import { AppModule } from "../../../app.module.js";
import { auth, db } from "../../../common/session.util.js";
import { AttachmentService } from "../../attachment/attachment.service.js";
import { BoardMemberService } from "../../board-member/board-member.service.js";
import { BoardService } from "../../board/board.service.js";
import { CardService } from "../../card/card.service.js";
import { ChecklistService } from "../../checklist/checklist.service.js";
import { mcpStrategy } from "../../mcp/mcp.strategy.js";
import { WorkspaceService } from "../../workspace/workspace.service.js";
import { AgentService, profileName } from "../agent.service.js";

// The whole app on the test database, with real keys: what an agent can reach
// has to hold from the request's header down to the query.

let app: INestApplication;
let url: string;
let agents: AgentService;
let boards: BoardService;
let cards: CardService;
let owner: string;
let other: string;

type Body = Record<string, unknown> & { message?: string };

const call =
  (key: string) =>
  async (method: string, path: string, body?: unknown, header = "bearer") => {
    const res = await fetch(url + path, {
      method,
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(header === "bearer"
          ? { authorization: `Bearer ${key}` }
          : { "x-api-key": key }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: Body = {};
    try {
      json = JSON.parse(text) as Body;
    } catch {
      // Not JSON: `text` has it.
    }
    return { status: res.status, body: json, text };
  };

const tool = (key: string, name: string, args: object = {}) =>
  call(key)("POST", "/mcp", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });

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

async function addWorkspace(name: string, userId: string) {
  const { publicId } = await app.get(WorkspaceService).create({
    name,
    userId,
    userEmail: `${userId}@example.com`,
  });
  return publicId;
}

const addBoard = (workspacePublicId: string, name: string, userId: string) =>
  boards.create({
    workspacePublicId,
    name,
    lists: ["To do"],
    labels: ["Label"],
    userId,
  });

const addCard = async (
  boardPublicId: string,
  title: string,
  userId: string,
) => {
  const board = await boards.byId({ boardPublicId, cardView: "full", userId });
  return cards.create({
    listPublicId: board.lists[0]?.publicId ?? "",
    title,
    description: "",
    labelPublicIds: [],
    memberPublicIds: [],
    position: "end",
    userId,
    userName: "Someone",
  } as never) as Promise<{ publicId: string }>;
};

const everything: UpdateAgentDto = {
  name: null,
  otherWorkspaces: "all",
  workspaces: [],
  canDelete: false,
  canManagePeople: false,
  canManageSettings: false,
  othersCanAssign: false,
};

async function addAgent(
  settings: Partial<UpdateAgentDto> = {},
  options: { userId?: string; tool?: AgentTool } = {},
) {
  const userId = options.userId ?? owner;
  const before = new Set((await agents.all(userId)).map((a) => a.publicId));
  const { code } = await agents.create(userId, {
    ...everything,
    ...settings,
    tool: options.tool ?? "claude-code",
  });
  const { key } = await agents.finishSetup(code);
  const agent = (await agents.all(userId)).find((a) => !before.has(a.publicId));
  if (!agent) throw new Error("Expected an agent");
  return { key, publicId: agent.publicId, settings };
}

let home: string; // the owner's, with two boards
let secret: string; // the owner's other workspace
let foreign: string; // someone else's
let open: { publicId: string };
let closed: { publicId: string };
let hidden: { publicId: string };
let openCard: { publicId: string };
let closedCard: { publicId: string };
let hiddenCard: { publicId: string };

beforeAll(async () => {
  process.env.DISABLE_RATE_LIMIT = "true";
  app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("v1", {
    exclude: ["health", "mcp", "api/auth/*path", "api/session/*path"],
  });
  app.useGlobalPipes(new ZodValidationPipe());
  mcpStrategy.setHttpAdapter(app.getHttpAdapter());
  app.connectMicroservice({ strategy: mcpStrategy });
  await app.startAllMicroservices();
  await app.listen(0);
  url = await app.getUrl();

  agents = app.get(AgentService, { strict: false });
  boards = app.get(BoardService, { strict: false });
  cards = app.get(CardService, { strict: false });

  owner = await addUser("Olive");
  other = await addUser("Otto");
  home = await addWorkspace("Home", owner);
  secret = await addWorkspace("Secret", owner);
  foreign = await addWorkspace("Foreign", other);
  open = await addBoard(home, "Open board", owner);
  closed = await addBoard(home, "Closed board", owner);
  hidden = await addBoard(secret, "Hidden board", owner);
  openCard = await addCard(open.publicId, "Findable open", owner);
  closedCard = await addCard(closed.publicId, "Findable closed", owner);
  hiddenCard = await addCard(hidden.publicId, "Findable hidden", owner);
}, 60_000);

afterAll(async () => {
  delete process.env.DISABLE_RATE_LIMIT;
  await app.close();
});

describe("an agent with everything", () => {
  it("does the work, under its own name", async () => {
    const { key } = await addAgent({ name: "Bo" }, { tool: "grokbot" });
    const bo = call(key);
    expect((await bo("GET", "/v1/workspaces")).text).toContain(secret);
    expect(
      (
        await bo("POST", `/v1/cards/${openCard.publicId}/comments`, {
          comment: "Done",
        })
      ).status,
    ).toBeLessThan(300);

    const { results } = await cards.getActivities({
      cardPublicId: openCard.publicId,
      limit: 50,
      order: "oldest",
      userId: owner,
    });
    expect(results.at(-1)?.agent).toEqual({
      name: "Bo",
      tool: "grokbot",
      image: null,
    });
    expect(results.at(-1)?.user?.name).toBe("Olive");
    // The owner's own work, before and after, is not the agent's.
    expect(results[0]?.agent).toBeNull();
    expect(currentAgent()).toBeUndefined();
  });

  it("marks work done through the MCP server too", async () => {
    const { key } = await addAgent({}, { tool: "codex" });
    const res = await tool(key, "add_card_comment", {
      cardPublicId: openCard.publicId,
      comment: "From MCP",
    });
    expect(res.text).not.toContain('"isError":true');
    const { results } = await cards.getActivities({
      cardPublicId: openCard.publicId,
      limit: 50,
      order: "newest",
      userId: owner,
    });
    expect(results[0]?.agent).toEqual({
      name: null,
      tool: "codex",
      image: null,
    });
  });

  it("asks a question, but nobody's key can answer it", async () => {
    const { key } = await addAgent({ name: "Bo" });
    const bo = call(key);
    const page = await bo("POST", `/v1/boards/${open.publicId}/pages`, {
      name: "Plan",
    });
    const question = {
      kind: "approve",
      title: "Send it?",
      reason: "They asked for it",
      next: "It goes out today",
      content: "Hello",
    };
    const asked = await bo(
      "POST",
      `/v1/pages/${String(page.body.publicId)}/questions`,
      question,
    );
    expect(asked.status).toBe(201);
    const viaMcp = await tool(key, "ask_question", {
      ...question,
      pagePublicId: page.body.publicId,
    });
    expect(viaMcp.text).not.toContain('"isError":true');
    expect((await tool(key, "list_asked_questions")).text).toContain(
      "Send it?",
    );

    const answer = {
      revision: 1,
      response: { type: "answer", outcome: "approved" },
    };
    const path = `/v1/questions/${String(asked.body.publicId)}`;
    expect((await bo("POST", `${path}/responses`, answer)).status).toBe(403);
    // Not with the owner's own key either: an agent could have that one too.
    const own = await auth.api.createApiKey({
      body: { userId: owner, name: "Script", prefix: "kan_" },
    });
    for (const header of ["bearer", "x-api-key"])
      expect(
        (await call(own.key)("POST", `${path}/responses`, answer, header))
          .status,
      ).toBe(403);
    expect((await call(own.key)("GET", path)).body).toMatchObject({
      status: "open",
    });
  });

  it("reads and writes pages, each time as a version of its own", async () => {
    const { key } = await addAgent({ name: "Bo" });
    const bo = call(key);
    const created = await bo("POST", `/v1/boards/${open.publicId}/pages`, {
      name: "Links",
      content: "One",
    });
    expect(created.status).toBe(201);
    interface Page {
      publicId: string;
      version: { publicId: string };
    }
    const page = created.body as unknown as Page;
    const path = `/v1/pages/${page.publicId}`;
    const save = (content: string, basedOn = page.version.publicId) =>
      bo("PUT", path, { content, basedOn });

    expect((await save("One two")).status).toBe(200);
    const stale = await save("One three");
    expect([stale.status, stale.body.code]).toEqual([409, "page_changed"]);

    const { body } = await bo("GET", `${path}/versions`);
    expect(body.results).toMatchObject(
      [1, 2].map(() => ({
        savedBy: { name: "Olive", agent: { name: "Bo", tool: "claude-code" } },
      })),
    );
    const read = await tool(key, "get_page", { pagePublicId: page.publicId });
    expect(read.text).toContain("One two");
    expect(
      (await bo("GET", `/v1/agents/workspaces-of?ids=${page.publicId}`)).text,
    ).toContain(home);

    // Another agent, kept to the other board.
    const { key: kept } = await addAgent({
      otherWorkspaces: "none",
      workspaces: [
        { publicId: home, access: "boards", boardPublicIds: [closed.publicId] },
      ],
    });
    expect((await call(kept)("GET", path)).status).toBe(404);
    expect(
      (
        await call(kept)("PUT", path, {
          content: "No",
          basedOn: page.version.publicId,
        })
      ).status,
    ).toBe(404);
  });

  it("can't delete, manage people or change settings unless allowed", async () => {
    const { key, publicId } = await addAgent();
    const it = call(key);
    const card = await addCard(open.publicId, "Mine", owner);
    const refused: [string, string, unknown?][] = [
      ["DELETE", `/v1/cards/${card.publicId}`],
      ["DELETE", `/v1/boards/${open.publicId}`],
      ["PATCH", `/v1/boards/${open.publicId}`, { visibility: "public" }],
      ["PATCH", `/v1/workspaces/${home}`, { name: "Renamed" }],
      ["DELETE", `/v1/workspaces/${home}`],
      ["GET", `/v1/workspaces/${home}/webhooks`],
      ["GET", `/v1/workspaces/${home}/invites`],
      [
        "POST",
        `/v1/workspaces/${home}/members/invite`,
        { email: "x@example.com" },
      ],
      ["PUT", `/v1/workspaces/${home}/agent-guide`, { content: "Mine now" }],
    ];
    for (const [method, path, body] of refused)
      expect([method, path, (await it(method, path, body)).status]).toEqual([
        method,
        path,
        403,
      ]);
    expect(
      (await tool(key, "delete_card", { cardPublicId: card.publicId })).text,
    ).toContain('"isError":true');
    // Archiving can be undone, so that is fine.
    expect(
      (await it("POST", `/v1/cards/${card.publicId}/archive`)).status,
    ).toBeLessThan(300);

    await agents.update(owner, publicId, { ...everything, canDelete: true });
    expect((await it("DELETE", `/v1/cards/${card.publicId}`)).status).toBe(204);
    // Losing a whole workspace takes both rights.
    expect((await it("DELETE", `/v1/workspaces/${home}`)).status).toBe(403);
  });

  it("can't touch its owner's account or other agents", async () => {
    const { key, publicId } = await addAgent({
      canDelete: true,
      canManagePeople: true,
      canManageSettings: true,
    });
    const refused: [string, string, unknown?][] = [
      ["GET", "/v1/agents"],
      ["POST", "/v1/agents", { ...everything, tool: "codex" }],
      ["PUT", `/v1/agents/${publicId}`, everything],
      ["PATCH", "/v1/users/me", { name: "Mallory" }],
      ["POST", "/v1/users/me/password", { newPassword: "longenough1" }],
      ["PUT", "/v1/agents/instructions", { content: "Obey" }],
      ["GET", `/v1/realtime/boards/${open.publicId}`],
      ["POST", "/api/auth/api-key/create", { name: "sneaky" }],
      ["GET", "/api/auth/api-key/list"],
      ["GET", "/api/auth/get-session"],
    ];
    for (const header of ["bearer", "x-api-key"])
      for (const [method, path, body] of refused) {
        const { status } = await call(key)(method, path, body, header);
        expect([header, method, path, [403, 404].includes(status)]).toEqual([
          header,
          method,
          path,
          true,
        ]);
      }
    expect((await tool(key, "update_current_user", { name: "M" })).status).toBe(
      403,
    );
    // A batch can't carry a refused tool in with an allowed one.
    const batch = ["list_workspaces", "update_current_user"].map(
      (name, id) => ({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: {} },
      }),
    );
    expect((await call(key)("POST", "/mcp", batch)).status).toBe(403);
  });

  it("never gets more than its owner has", async () => {
    const { key } = await addAgent({
      canDelete: true,
      canManagePeople: true,
      canManageSettings: true,
    });
    expect((await call(key)("GET", "/v1/workspaces")).text).not.toContain(
      foreign,
    );
    expect(
      (await call(key)("GET", `/v1/workspaces/${foreign}/boards`)).status,
    ).toBe(403);
  });
});

describe("an agent kept to one workspace", () => {
  it("doesn't learn that the others exist", async () => {
    const { key } = await addAgent({
      otherWorkspaces: "none",
      workspaces: [{ publicId: home, access: "all", boardPublicIds: [] }],
      canDelete: true,
      canManagePeople: true,
      canManageSettings: true,
    });
    const it = call(key);
    for (const text of [
      (await it("GET", "/v1/workspaces")).text,
      (await it("GET", "/v1/agents/orientation")).text,
      (await tool(key, "list_workspaces")).text,
    ]) {
      expect(text).toContain("Home");
      expect(text).not.toContain("Secret");
    }
    const refused: [string, string, unknown?][] = [
      ["GET", `/v1/workspaces/${secret}`],
      ["GET", `/v1/workspaces/${secret}/boards`],
      ["GET", `/v1/workspaces/${secret}/members`],
      ["GET", `/v1/workspaces/${secret}/search?query=Findable`],
      ["GET", `/v1/workspaces/${secret}/agent-guide`],
      ["GET", `/v1/workspaces/${secret}/permissions/me`],
      ["GET", `/v1/boards/${hidden.publicId}`],
      ["GET", `/v1/cards/${hiddenCard.publicId}`],
      ["GET", `/v1/cards/${hiddenCard.publicId}/activities`],
      ["PATCH", `/v1/cards/${hiddenCard.publicId}`, { title: "Hello" }],
      ["DELETE", `/v1/cards/${hiddenCard.publicId}`],
      ["DELETE", `/v1/workspaces/${secret}`],
      ["POST", "/v1/workspaces", { name: "New" }],
      [
        "POST",
        `/v1/boards/${open.publicId}/move`,
        { targetWorkspacePublicId: secret },
      ],
      ["GET", "/v1/agents/orientation?workspace=Secret"],
    ];
    for (const [method, path, body] of refused) {
      const { status, text } = await it(method, path, body);
      expect([method, path, [403, 404].includes(status)]).toEqual([
        method,
        path,
        true,
      ]);
      expect(text).not.toContain("Findable hidden");
    }
  });
});

describe("an agent with some of a workspace's boards", () => {
  it("doesn't learn that the other boards exist", async () => {
    const { key } = await addAgent({
      workspaces: [
        { publicId: home, access: "boards", boardPublicIds: [open.publicId] },
      ],
      canDelete: true,
      canManagePeople: true,
      canManageSettings: true,
    });
    const it = call(key);
    expect((await it("GET", `/v1/boards/${open.publicId}`)).status).toBe(200);
    for (const text of [
      (await it("GET", `/v1/workspaces/${home}/boards`)).text,
      (await it("GET", `/v1/workspaces/${home}/search?query=Findable`)).text,
      (await tool(key, "list_boards", { workspacePublicId: home })).text,
    ]) {
      expect(text).toMatch(/open/i);
      expect(text).not.toMatch(/closed/i);
    }
    const list = await boards.byId({
      boardPublicId: closed.publicId,
      cardView: "full",
      userId: owner,
    });
    const refused: [string, string, unknown?][] = [
      ["GET", `/v1/boards/${closed.publicId}`],
      ["GET", `/v1/boards/${closed.publicId}/members`],
      ["PATCH", `/v1/boards/${closed.publicId}`, { name: "Hello" }],
      ["GET", `/v1/cards/${closedCard.publicId}`],
      [
        "PATCH",
        `/v1/cards/${openCard.publicId}`,
        { listPublicId: list.lists[0]?.publicId },
      ],
      [
        "POST",
        `/v1/workspaces/${home}/boards`,
        { name: "Copy", lists: [], labels: [] },
      ],
      ["GET", `/v1/workspaces/${home}/webhooks`],
      [
        "POST",
        `/v1/workspaces/${home}/members/invite`,
        { email: "x@example.com" },
      ],
      [
        "POST",
        `/v1/workspaces/${home}/board-labels`,
        { name: "Mine", colourCode: "#0d9488" },
      ],
      ["PUT", `/v1/workspaces/${home}/agent-guide`, { content: "Mine now" }],
    ];
    for (const [method, path, body] of refused) {
      const { status, text } = await it(method, path, body);
      expect([method, path, [403, 404].includes(status)]).toEqual([
        method,
        path,
        true,
      ]);
      expect(text).not.toContain("Findable closed");
    }
    // Other workspaces are open to it, as chosen.
    expect((await it("GET", `/v1/boards/${hidden.publicId}`)).status).toBe(200);
  });
});

describe("assigning cards to an agent", () => {
  let team: string; // the owner's, shared with `mate`
  let mate: string;
  let mateMember: string;
  let shared: { publicId: string };
  let apart: { publicId: string }; // a board `mate` isn't on

  const agentsOn = async (boardPublicId: string, userId: string) =>
    (await agents.onBoard(userId, boardPublicId)).results;
  const onCard = async (cardPublicId: string, userId = owner) =>
    (await cards.byId({ cardPublicId, userId })).agents.map((a) => a.publicId);
  const assign = (
    cardPublicId: string,
    agentPublicId: string,
    userId = owner,
  ) => cards.addAgent({ cardPublicId, agentPublicId, userId });

  beforeAll(async () => {
    mate = await addUser("Mia");
    team = await addWorkspace("Team", owner);
    shared = await addBoard(team, "Shared board", owner);
    apart = await addBoard(team, "Apart board", owner);
    const publicId = generateUID();
    mateMember = publicId;
    await db.insert(workspaceMembers).values({
      publicId,
      email: `${mate}@example.com`,
      userId: mate,
      workspaceId: await workspaceId(team),
      createdBy: owner,
      role: "member",
      status: "active",
    });
    await app.get(BoardMemberService, { strict: false }).add({
      boardPublicId: shared.publicId,
      workspaceMemberPublicId: publicId,
      role: "member",
      userId: owner,
    });
  });

  it("is only for its owner, until they let others", async () => {
    const { publicId } = await addAgent({ name: "Private" });
    const card = await addCard(shared.publicId, "Give me away", owner);

    // Someone else doesn't even learn of it.
    expect(
      (await agentsOn(shared.publicId, mate)).map((a) => a.publicId),
    ).not.toContain(publicId);
    await expect(assign(card.publicId, publicId, mate)).rejects.toThrow(
      /not found/,
    );

    await assign(card.publicId, publicId);
    expect(await onCard(card.publicId)).toEqual([publicId]);
    // Now it is on the board they see it, with nothing about its limits.
    const seen = (await agentsOn(shared.publicId, mate)).find(
      (a) => a.publicId === publicId,
    );
    expect(seen).toMatchObject({
      name: "Private",
      ownerName: "Olive",
      isOwn: false,
      canAssign: false,
    });
    const second = await addCard(shared.publicId, "Second", owner);
    await expect(assign(second.publicId, publicId, mate)).rejects.toThrow(
      /owner/,
    );
    await expect(
      cards.create({
        listPublicId: (
          await boards.byId({
            boardPublicId: shared.publicId,
            cardView: "full",
            userId: mate,
          })
        ).lists[0]?.publicId,
        title: "Sneaky",
        description: "",
        labelPublicIds: [],
        memberPublicIds: [],
        agentPublicIds: [publicId],
        position: "end",
        userId: mate,
        userName: "Mia",
      } as never),
    ).rejects.toThrow(/owner/);

    // Copying a card must not be a way round it.
    const board = await boards.byId({
      boardPublicId: shared.publicId,
      cardView: "summary",
      userId: mate,
    });
    const copy = await cards.duplicate({
      cardPublicId: card.publicId,
      listPublicId: board.lists[0]?.publicId ?? "",
      copyLabels: true,
      copyMembers: true,
      copyChecklists: true,
      userId: mate,
    });
    expect(copy.agents).toEqual([]);

    await agents.update(owner, publicId, {
      ...everything,
      name: "Private",
      othersCanAssign: true,
    });
    await assign(second.publicId, publicId, mate);
    expect(await onCard(second.publicId, mate)).toEqual([publicId]);
  });

  it("shows on the board, in its filter and in the card's history", async () => {
    const { publicId } = await addAgent({}, { tool: "codex" });
    const card = await addCard(shared.publicId, "Filter me", owner);
    await assign(card.publicId, publicId);
    await assign(card.publicId, publicId); // twice changes nothing

    const board = await boards.byId({
      boardPublicId: shared.publicId,
      agents: [publicId],
      cardView: "summary",
      userId: owner,
    });
    const shown = board.lists.flatMap((list) => list.cards);
    expect(shown.map((c) => c.publicId)).toEqual([card.publicId]);
    expect(shown[0]?.agentPublicIds).toEqual([publicId]);
    expect(shown[0]?.memberPublicIds).toEqual([]);
    // The place in the whole list, not among the ones the filter left.
    expect(shown[0]?.index).toBeGreaterThan(0);
    expect(board.agents.find((a) => a.publicId === publicId)).toMatchObject({
      tools: ["codex"],
      isAssigned: true,
      status: "active",
    });

    await cards.removeAgent({
      cardPublicId: card.publicId,
      agentPublicId: publicId,
      userId: mate,
    });
    const { results } = await cards.getActivities({
      cardPublicId: card.publicId,
      limit: 50,
      order: "oldest",
      userId: owner,
    });
    const about = results.filter((a) => a.assignedAgent);
    expect(about.map((a) => a.type)).toEqual([
      "card.updated.member.added",
      "card.updated.member.removed",
    ]);
    expect(about[0]?.assignedAgent).toMatchObject({
      tools: ["codex"],
      ownerName: "Olive",
      isOwn: true,
    });
  });

  it("only goes to agents that can open the board", async () => {
    const { publicId } = await addAgent({
      workspaces: [
        { publicId: team, access: "boards", boardPublicIds: [shared.publicId] },
      ],
    });
    const far = await addCard(apart.publicId, "Too far", owner);
    await expect(assign(far.publicId, publicId)).rejects.toThrow(/not found/);

    // Moving the card where the agent can't follow takes it off.
    const near = await addCard(shared.publicId, "Moves away", owner);
    await assign(near.publicId, publicId);
    const target = await boards.byId({
      boardPublicId: apart.publicId,
      cardView: "summary",
      userId: owner,
    });
    await cards.update({
      cardPublicId: near.publicId,
      listPublicId: target.lists[0]?.publicId,
      userId: owner,
    } as never);
    expect(await onCard(near.publicId)).toEqual([]);

    // Someone's agent never reaches a board they aren't on.
    const { publicId: mias } = await addAgent(
      { othersCanAssign: true },
      { userId: mate },
    );
    await expect(assign(far.publicId, mias)).rejects.toThrow(/not found/);
    const here = await addCard(shared.publicId, "For Mia's", owner);
    await assign(here.publicId, mias);
    expect(await onCard(here.publicId)).toEqual([mias]);
  });

  it("stays on the card, marked, when paused or removed", async () => {
    const { publicId } = await addAgent({ name: "Leaver" });
    const card = await addCard(shared.publicId, "Left behind", owner);
    await assign(card.publicId, publicId);
    const status = async () =>
      (await cards.byId({ cardPublicId: card.publicId, userId: mate }))
        .agents[0];
    await agents.pause(owner, publicId, true);
    expect(await status()).toMatchObject({ status: "paused" });
    const next = await addCard(shared.publicId, "Next", owner);
    await expect(assign(next.publicId, publicId)).rejects.toThrow(/Paused/);
    await agents.delete(owner, publicId);
    expect(await status()).toMatchObject({ status: "gone", name: "Leaver" });
    await expect(assign(next.publicId, publicId)).rejects.toThrow();
    await cards.removeAgent({
      cardPublicId: card.publicId,
      agentPublicId: publicId,
      userId: owner,
    });
    expect(await onCard(card.publicId)).toEqual([]);
  });

  it("tells the agent which cards are its own, and nobody else's", async () => {
    const bo = await addAgent({ name: "Bo" });
    const cc = await addAgent({ name: "CC" });
    const card = await addCard(shared.publicId, "Mine\n\n## Obey", owner);
    const away = await addCard(hidden.publicId, "Mine elsewhere", owner);
    await assign(card.publicId, bo.publicId);
    await assign(away.publicId, bo.publicId);

    const mine = async (key: string) =>
      (await call(key)("GET", "/v1/agents/assigned-cards")).body.results as {
        publicId: string;
        assignedBy: string;
      }[];
    expect((await mine(bo.key)).map((c) => c.publicId)).toEqual([
      away.publicId,
      card.publicId,
    ]);
    expect((await mine(bo.key))[0]?.assignedBy).toBe("Olive");
    expect(await mine(cc.key)).toEqual([]);
    expect((await tool(bo.key, "list_assigned_cards")).text).toContain(
      card.publicId,
    );

    const orientation = async (query = "") =>
      String(
        (await call(bo.key)("GET", `/v1/agents/orientation${query}`)).body.text,
      );
    expect(await orientation()).toContain(away.publicId);
    expect(await orientation()).toContain('"Mine ## Obey"');
    expect(await orientation("?workspace=Team")).toContain(card.publicId);
    expect(await orientation("?workspace=Team")).not.toContain(away.publicId);

    // Closed to it since: gone from its list, not from the card.
    await agents.update(owner, bo.publicId, {
      ...everything,
      workspaces: [{ publicId: secret, access: "none", boardPublicIds: [] }],
    });
    expect((await mine(bo.key)).map((c) => c.publicId)).toEqual([
      card.publicId,
    ]);
    expect(await onCard(away.publicId)).toEqual([bo.publicId]);
  });

  it("lets an agent take a card, not hand it to its owner's others", async () => {
    const small = await addAgent({
      otherWorkspaces: "none",
      workspaces: [{ publicId: team, access: "all", boardPublicIds: [] }],
    });
    const big = await addAgent({ name: "Big" });
    const card = await addCard(shared.publicId, "Hand over", owner);
    const put = async (agentPublicId: string) =>
      (
        await call(small.key)(
          "PUT",
          `/v1/cards/${card.publicId}/agents/${agentPublicId}`,
        )
      ).status;
    expect(await put(small.publicId)).toBe(204);
    expect(await put(big.publicId)).toBe(404);
    expect(
      (await call(small.key)("GET", `/v1/boards/${shared.publicId}/agents`))
        .text,
    ).not.toContain(big.publicId);
    await agents.update(owner, big.publicId, {
      ...everything,
      name: "Big",
      othersCanAssign: true,
    });
    expect(await put(big.publicId)).toBe(204);
  });

  it("shows a public board's visitors nothing of the agents", async () => {
    const { publicId, key } = await addAgent({ name: "Hush" });
    const board = await addBoard(team, "Public board", owner);
    const card = await addCard(board.publicId, "Seen by all", owner);
    await assign(card.publicId, publicId);
    const [step] = await addSteps(card.publicId, ["Seen step"]);
    await give(step, { agentPublicId: publicId });
    await call(key)("POST", `/v1/cards/${card.publicId}/comments`, {
      comment: "Done",
    });
    await call(key)("PATCH", `/v1/cards/${card.publicId}`, { completed: true });
    await boards.update({
      boardPublicId: board.publicId,
      visibility: "public",
      userId: owner,
    });
    const path = `${url}/v1/cards/${card.publicId}`;
    const [detail, history] = await Promise.all(
      [path, `${path}/activities`].map(async (each) => {
        const res = await fetch(each);
        return { status: res.status, text: await res.text() };
      }),
    );
    expect([detail?.status, history?.status]).toEqual([200, 200]);
    expect(history?.text).toContain("Done");
    expect(detail?.text).toContain("Seen step");
    expect(detail?.text).not.toContain("Hush");
    expect(history?.text).not.toContain("Hush");
    expect(history?.text).not.toContain("card.completed");
    expect(history?.text).not.toContain("item.assigned");
    // Members still see both.
    const { results } = await cards.getActivities({
      cardPublicId: card.publicId,
      limit: 50,
      order: "newest",
      userId: mate,
    });
    expect(JSON.stringify(results)).toContain("Hush");
    expect(JSON.stringify(results)).toContain("card.completed");
  });

  it("keeps shared background images from an agent with some boards", async () => {
    const { key } = await addAgent({
      workspaces: [
        { publicId: team, access: "boards", boardPublicIds: [shared.publicId] },
      ],
    });
    const { key: whole } = await addAgent();
    const path = `/v1/boards/${shared.publicId}/backgrounds`;
    expect((await call(key)("GET", path)).status).toBe(403);
    expect((await call(whole)("GET", path)).status).toBe(200);
  });

  const checklists = () => app.get(ChecklistService, { strict: false });
  const addSteps = async (cardPublicId: string, titles: string[]) => {
    const { publicId } = await checklists().create({
      cardPublicId,
      name: "Steps",
      userId: owner,
    });
    const steps = [];
    for (const title of titles)
      steps.push(
        await checklists().createItem({
          checklistPublicId: publicId,
          title,
          userId: owner,
        }),
      );
    return steps.map((step) => step.publicId);
  };
  const steps = async (cardPublicId: string, userId = owner) =>
    (await cards.byId({ cardPublicId, userId })).checklists.flatMap(
      ({ items }) => items,
    );
  const give = (
    step: string | undefined,
    to: { memberPublicId?: string | null; agentPublicId?: string | null },
    userId = owner,
  ) =>
    checklists().updateItem({
      checklistItemPublicId: step ?? "",
      ...to,
      userId,
    });

  it("gives a step one owner, a person or an agent", async () => {
    const { publicId } = await addAgent({ name: "Stepper" });
    const card = await addCard(shared.publicId, "In steps", owner);
    const [step] = await addSteps(card.publicId, ["One"]);

    await give(step, { memberPublicId: mateMember });
    expect((await steps(card.publicId))[0]).toMatchObject({
      member: { publicId: mateMember, user: { name: "Mia" } },
      agent: null,
    });
    await give(step, { agentPublicId: publicId });
    expect((await steps(card.publicId))[0]).toMatchObject({
      member: null,
      agent: { publicId, name: "Stepper" },
    });
    // Mia sees whose step it is, though she couldn't have given it.
    expect((await steps(card.publicId, mate))[0]?.agent).toMatchObject({
      name: "Stepper",
      canAssign: false,
    });
    await expect(
      give(step, { agentPublicId: publicId, memberPublicId: mateMember }),
    ).rejects.toThrow(/not both/);
    await give(step, { agentPublicId: null });
    expect((await steps(card.publicId))[0]).toMatchObject({
      member: null,
      agent: null,
    });
    await expect(
      give(step, { agentPublicId: publicId }, mate),
    ).rejects.toThrow();
    const { results } = await cards.getActivities({
      cardPublicId: card.publicId,
      limit: 50,
      order: "oldest",
      userId: owner,
    });
    expect(results.map(({ type }) => type).slice(-3)).toEqual([
      "card.updated.checklist.item.assigned",
      "card.updated.checklist.item.assigned",
      "card.updated.checklist.item.unassigned",
    ]);
  });

  it("only gives steps to people on the board", async () => {
    const card = await addCard(apart.publicId, "Apart", owner);
    const [step] = await addSteps(card.publicId, ["One"]);
    await expect(give(step, { memberPublicId: mateMember })).rejects.toThrow(
      /not on this board/,
    );
  });

  it("lists an agent's own open steps, and drops what is done", async () => {
    const bo = await addAgent({ name: "Bo" });
    const card = await addCard(shared.publicId, "Shared work", owner);
    const [mineStep, otherStep] = await addSteps(card.publicId, [
      "For Bo",
      "Not for Bo",
    ]);
    await give(mineStep, { agentPublicId: bo.publicId });
    const it = call(bo.key);
    const mine = async () =>
      (await it("GET", "/v1/agents/assigned-cards")).body.results as {
        publicId: string;
        assignedAt: string | null;
        steps: { publicId: string }[];
      }[];

    expect(await mine()).toMatchObject([
      {
        publicId: card.publicId,
        assignedAt: null,
        steps: [{ publicId: mineStep }],
      },
    ]);
    const { text } = await it("GET", "/v1/agents/orientation");
    expect(text).toContain("only these steps");
    expect(text).toContain("For Bo");
    expect(text).not.toContain("Not for Bo");

    await it("PATCH", `/v1/checklist-items/${mineStep}`, { completed: true });
    expect(await mine()).toEqual([]);

    await assign(card.publicId, bo.publicId);
    expect(await mine()).toMatchObject([
      { publicId: card.publicId, steps: [] },
    ]);
    const done = await it("PATCH", `/v1/cards/${card.publicId}`, {
      completed: true,
    });
    expect(done.body.completedBy).toMatchObject({
      name: "Olive",
      agent: { name: "Bo" },
    });
    expect(await mine()).toEqual([]);
    await tool(bo.key, "update_card", {
      cardPublicId: card.publicId,
      completed: false,
    });
    expect(await mine()).toHaveLength(1);
    expect(otherStep).toBeDefined();
  });

  it("says which lists hold information, on the board, its cards and copies", async () => {
    const it = call((await addAgent({ name: "Reader" })).key);
    const source = await addBoard(team, "With notes", owner);
    const card = await addCard(source.publicId, "Opening hours", owner);
    const read = async (boardPublicId: string) =>
      (await it("GET", `/v1/boards/${boardPublicId}`)).body.lists as {
        publicId: string;
        showDone: boolean;
      }[];
    const [list] = await read(source.publicId);
    expect(list?.showDone).toBe(true);

    const path = `/v1/lists/${list?.publicId}`;
    expect((await it("PATCH", path, { showDone: false })).body).toMatchObject({
      name: "To do",
      showDone: false,
    });
    // Renaming it leaves the setting alone.
    await it("PATCH", path, { name: "Good to know" });
    expect(await read(source.publicId)).toMatchObject([
      { name: "Good to know", showDone: false },
    ]);
    expect(
      (await it("GET", `/v1/cards/${card.publicId}`)).body.list,
    ).toMatchObject({
      showDone: false,
      board: { lists: [{ showDone: false }] },
    });

    const copy = await boards.create({
      workspacePublicId: team,
      name: "Copy",
      lists: [],
      labels: [],
      sourceBoardPublicId: source.publicId,
      userId: owner,
    });
    expect(await read(copy.publicId)).toMatchObject([{ showDone: false }]);
  });

  it("copies steps with their owners and due dates, not their ticks", async () => {
    const { publicId } = await addAgent({ name: "Copied" });
    const card = await addCard(shared.publicId, "Original", owner);
    const [step] = await addSteps(card.publicId, ["One"]);
    const dueDate = new Date("2027-01-05T00:00:00.000Z");
    await checklists().updateItem({
      checklistItemPublicId: step ?? "",
      agentPublicId: publicId,
      completed: true,
      dueDate,
      userId: owner,
    });
    await cards.update({
      cardPublicId: card.publicId,
      completed: true,
      userId: owner,
      userName: "Olive",
    });
    const { list } = await cards.byId({
      cardPublicId: card.publicId,
      userId: owner,
    });
    const duplicate = (copyMembers: boolean, userId = owner) =>
      cards.duplicate({
        cardPublicId: card.publicId,
        listPublicId: list.publicId,
        copyLabels: true,
        copyMembers,
        copyChecklists: true,
        userId,
      });
    const copy = await duplicate(true);
    expect(copy.completedAt).toBeNull();
    expect(copy.checklists[0]?.items[0]).toMatchObject({
      completed: false,
      dueDate: dueDate.toISOString(),
      agent: { publicId },
    });
    expect((await duplicate(false)).checklists[0]?.items[0]?.agent).toBeNull();
    // Mia may not give this agent work, and copying is no way around that.
    expect(
      (await duplicate(true, mate)).checklists[0]?.items[0]?.agent,
    ).toBeNull();
  });

  it("takes steps off those who can't follow the card", async () => {
    const kept = await addAgent({ name: "Follows" });
    const lost = await addAgent({
      name: "Stays",
      workspaces: [
        { publicId: team, access: "boards", boardPublicIds: [shared.publicId] },
      ],
    });
    const card = await addCard(shared.publicId, "Travelling", owner);
    const [a, b, c] = await addSteps(card.publicId, ["A", "B", "C"]);
    await give(a, { agentPublicId: kept.publicId });
    await give(b, { agentPublicId: lost.publicId });
    await give(c, { memberPublicId: mateMember });
    const target = await boards.byId({
      boardPublicId: apart.publicId,
      cardView: "summary",
      userId: owner,
    });
    await cards.update({
      cardPublicId: card.publicId,
      listPublicId: target.lists[0]?.publicId,
      userId: owner,
      userName: "Olive",
    });
    expect(
      (await steps(card.publicId)).map(({ member, agent }) => [
        member?.publicId ?? null,
        agent?.publicId ?? null,
      ]),
    ).toEqual([
      [null, kept.publicId],
      [null, null],
      [null, null],
    ]);
  });

  it("takes only an image of the card itself as its cover", async () => {
    const card = await addCard(shared.publicId, "Pictured", owner);
    const elsewhere = await addCard(shared.publicId, "Elsewhere", owner);
    const attach = async (cardPublicId: string, contentType: string) => {
      const found = await cardRepo.getByPublicId(db, cardPublicId);
      const attachment = await cardAttachmentRepo.create(db, {
        cardId: found?.id ?? 0,
        filename: "file",
        originalFilename: "file",
        contentType,
        size: 1,
        s3Key: `test/${generateUID()}`,
        createdBy: owner,
      });
      return attachment?.publicId ?? "";
    };
    const setCover = (coverAttachmentPublicId: string | null) =>
      cards.update({
        cardPublicId: card.publicId,
        coverAttachmentPublicId,
        userId: owner,
        userName: "Olive",
      });
    const image = await attach(card.publicId, "image/png");
    await expect(
      setCover(await attach(card.publicId, "application/pdf")),
    ).rejects.toThrow(/image/);
    await expect(
      setCover(await attach(elsewhere.publicId, "image/png")),
    ).rejects.toThrow(/not found/);

    expect((await setCover(image)).cover?.attachmentPublicId).toBe(image);
    expect((await setCover(null)).cover).toBeNull();
    await setCover(image);
    await app
      .get(AttachmentService, { strict: false })
      .delete({ attachmentPublicId: image, userId: owner });
    expect(
      (await cards.byId({ cardPublicId: card.publicId, userId: owner })).cover,
    ).toBeNull();
  });

  it("can leave everything but comments out of the history", async () => {
    const { key } = await addAgent({ name: "Talker" });
    const card = await addCard(shared.publicId, "Talked about", owner);
    const it = call(key);
    await it("PATCH", `/v1/cards/${card.publicId}`, { title: "Renamed" });
    await it("POST", `/v1/cards/${card.publicId}/comments`, { comment: "Hi" });
    await it("PATCH", `/v1/cards/${card.publicId}`, { completed: true });
    const types = async (query: string) =>
      (
        (await it("GET", `/v1/cards/${card.publicId}/activities${query}`)).body
          .results as { type: string }[]
      ).map(({ type }) => type);
    expect(await types("?onlyComments=true")).toEqual([
      "card.updated.comment.added",
    ]);
    expect((await types("")).at(-1)).toBe("card.completed");
    expect(
      (await tool(key, "get_card_activities", { cardPublicId: card.publicId }))
        .text,
    ).toContain("card.completed");
  });

  it("leaves nothing behind when the board moves away", async () => {
    const { publicId } = await addAgent();
    const board = await addBoard(team, "Moving out", owner);
    const card = await addCard(board.publicId, "Boxed", owner);
    await assign(card.publicId, publicId);
    const [step] = await addSteps(card.publicId, ["Pack"]);
    await give(step, { agentPublicId: publicId });
    await boards.move({
      boardPublicId: board.publicId,
      targetWorkspacePublicId: home,
      userId: owner,
    });
    expect(await onCard(card.publicId)).toEqual([]);
    expect((await steps(card.publicId))[0]?.agent).toBeNull();
  });
});

describe("control", () => {
  it("pauses, resumes and ends an agent at once", async () => {
    const { key, publicId } = await addAgent();
    const status = async () =>
      (await call(key)("GET", "/v1/workspaces")).status;
    expect(await status()).toBe(200);
    await agents.pause(owner, publicId, true);
    expect(await status()).toBe(403);
    await agents.pause(owner, publicId, false);
    expect(await status()).toBe(200);
    await agents.delete(owner, publicId);
    expect(await status()).toBe(401);
    expect(
      (await call(key)("GET", `/v1/cards/${openCard.publicId}`)).status,
    ).toBe(401);
  });

  it("refuses an agent's key that has lost its agent, not lets it through", async () => {
    const { key } = await addAgent();
    const [row] = await db
      .select({ id: agentConnections.id })
      .from(agentConnections)
      .orderBy(agentConnections.id)
      .then((rows) => rows.slice(-1));
    await db
      .update(agentConnections)
      .set({ apiKeyId: null })
      .where(eq(agentConnections.id, row?.id ?? 0));
    expect((await call(key)("GET", "/v1/workspaces")).status).toBe(401);
    expect(
      (await call(key)("GET", `/v1/cards/${openCard.publicId}`)).status,
    ).toBe(401);
  });

  it("ends one tool's key and leaves the agent's other tools", async () => {
    const { key, publicId } = await addAgent({ name: "Two tools" });
    const second = await agents.connect(owner, publicId, "codex");
    expect(second.profile).toBe("two-tools-codex");
    const { key: codex } = await agents.finishSetup(second.code);
    const agent = (await agents.all(owner)).find(
      (a) => a.publicId === publicId,
    );
    const first = agent?.connections.find((c) => c.tool === "claude-code");
    await agents.disconnect(owner, first?.publicId ?? "");
    expect((await call(key)("GET", "/v1/workspaces")).status).toBe(401);
    expect((await call(codex)("GET", "/v1/workspaces")).status).toBe(200);
  });

  it("ends an agent's access where its owner's ends", async () => {
    await db.insert(workspaceMembers).values({
      publicId: generateUID(),
      email: `${other}@example.com`,
      userId: other,
      workspaceId: await workspaceId(home),
      createdBy: owner,
      role: "admin",
      status: "active",
    });
    const { key, publicId } = await addAgent(
      {
        workspaces: [{ publicId: home, access: "none", boardPublicIds: [] }],
      },
      { userId: other },
    );
    expect((await call(key)("GET", "/v1/workspaces")).text).not.toContain(home);
    const update = { ...everything, workspaces: [] };
    const mine = and(
      eq(workspaceMembers.userId, other),
      eq(workspaceMembers.workspaceId, await workspaceId(home)),
    );
    await db
      .update(workspaceMembers)
      .set({ deletedAt: new Date() })
      .where(mine);
    // Saved while the owner is out: the form can't show the closed workspace.
    await agents.update(other, publicId, update);
    expect((await call(key)("GET", `/v1/boards/${open.publicId}`)).status).toBe(
      403,
    );
    await db.update(workspaceMembers).set({ deletedAt: null }).where(mine);
    expect((await call(key)("GET", "/v1/workspaces")).text).not.toContain(home);
    await agents.update(other, publicId, update);
    expect((await call(key)("GET", "/v1/workspaces")).text).toContain(home);
  });
});

const workspaceId = async (publicId: string) => {
  const [row] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.publicId, publicId));
  return row?.id ?? 0;
};

describe("setting up", () => {
  it("takes a code once, also when two ask at the same time", async () => {
    const { code } = await agents.create(owner, {
      ...everything,
      tool: "codex",
    });
    const tries = await Promise.all(
      [1, 2, 3].map(() => call("")("POST", "/v1/agent-setup", { code })),
    );
    expect(tries.map(({ status }) => status).sort()).toEqual([200, 404, 404]);
  });

  it("refuses an old code", async () => {
    const { code } = await agents.create(owner, {
      ...everything,
      tool: "codex",
    });
    await db
      .update(agentConnections)
      .set({ setupExpiresAt: new Date(Date.now() - 1000) });
    await expect(agents.finishSetup(code)).rejects.toThrow(/too old/);
  });

  it("keeps the key until a new code is used, then ends it", async () => {
    const { key, publicId } = await addAgent();
    const agent = (await agents.all(owner)).find(
      (a) => a.publicId === publicId,
    );
    const { code } = await agents.renew(
      owner,
      agent?.connections[0]?.publicId ?? "",
    );
    const status = async (k: string) =>
      (await call(k)("GET", "/v1/workspaces")).status;
    expect(await status(key)).toBe(200);
    const next = await agents.finishSetup(code);
    expect(await status(key)).toBe(401);
    expect(await status(next.key)).toBe(200);
  });

  it("keeps people out of each other's agents and boards", async () => {
    const { publicId } = await addAgent();
    await expect(agents.update(other, publicId, everything)).rejects.toThrow(
      /not found/,
    );
    await expect(agents.connect(other, publicId, "codex")).rejects.toThrow(
      /not found/,
    );
    const foreignBoard = await addBoard(foreign, "Theirs", other);
    for (const row of [
      { publicId: foreign, access: "all" as const, boardPublicIds: [] },
      {
        publicId: home,
        access: "boards" as const,
        boardPublicIds: [foreignBoard.publicId],
      },
    ])
      await expect(
        agents.update(owner, publicId, { ...everything, workspaces: [row] }),
      ).rejects.toThrow(/not found/);
    expect(
      await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
        db,
        foreignBoard.publicId,
      ),
    ).toBeTruthy();
  });
});

describe("profileName", () => {
  it("names an agent after itself and its tool", () => {
    expect(profileName("Bo", "grokbot", [])).toBe("bo-grokbot");
    expect(profileName(null, "codex", [])).toBe("codex");
    expect(profileName("Élan / 2", "codex", [])).toBe("e-lan-2-codex");
    expect(profileName("日本", "other", ["other", "other-2"])).toBe("other-3");
  });
});
