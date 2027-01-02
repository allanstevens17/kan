import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { CurrentAgent } from "@kan/db/agent-context";
import { setAgentReader } from "@kan/db/agent-context";
import {
  agentConnections,
  agents,
  boardMembers,
  boards,
  users,
  workspaceMemberPermissions,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { questionBlock, questionIdsIn } from "@kan/shared/questions";
import { generateUID } from "@kan/shared/utils";

import type {
  AskQuestionDto,
  QuestionNoteDto,
  RespondToQuestionDto,
  ReviseQuestionDto,
} from "../dto/question.dto.js";
import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { QuestionService } from "../question.service.js";

// Runs against the test database with real permission checks.

const tabs = new BoardTabService();
const questions = new QuestionService(tabs);
const boardService = new BoardService();

interface Person {
  id: string;
  member: string;
  memberId: number;
}
let ada: Person; // admin
let max: Person; // on the board
let sam: Person; // in the workspace, not on the board
let workspace: { id: number; publicId: string };
let bo: CurrentAgent; // Ada's
let cy: CurrentAgent; // Max's
let boardPublicId: string;
let page: string;

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

async function addPerson(name: string, role: "admin" | "member") {
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    name,
    email: `${id}@example.com`,
    image: name === "Max" ? "https://example.com/max.png" : null,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return async () => {
    const member = first(
      await db
        .insert(workspaceMembers)
        .values({
          publicId: generateUID(),
          email: `${id}@example.com`,
          userId: id,
          workspaceId: workspace.id,
          createdBy: id,
          role,
          status: "active",
        })
        .returning({
          id: workspaceMembers.id,
          publicId: workspaceMembers.publicId,
        }),
    );
    return { id, member: member.publicId, memberId: member.id };
  };
}

async function addAgent(userId: string, name: string): Promise<CurrentAgent> {
  const agent = first(
    await db
      .insert(agents)
      .values({ publicId: generateUID(), userId, name, otherWorkspaces: "all" })
      .returning({ id: agents.id }),
  );
  const connection = first(
    await db
      .insert(agentConnections)
      .values({
        publicId: generateUID(),
        agentId: agent.id,
        tool: "other",
        profile: name.toLowerCase(),
      })
      .returning({ id: agentConnections.id }),
  );
  return {
    userId,
    agentId: agent.id,
    connectionId: connection.id,
    name,
    tool: "other",
    otherWorkspaces: "all",
    workspaces: new Map(),
    boardIds: new Set(),
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
  };
}

/** Does something as an agent. */
const as = async <T>(agent: CurrentAgent, work: () => Promise<T>) => {
  setAgentReader(() => agent);
  try {
    return await work();
  } finally {
    setAgentReader(() => undefined);
  }
};

beforeAll(async () => {
  const joinAda = await addPerson("Ada", "admin");
  const joinMax = await addPerson("Max", "member");
  const joinSam = await addPerson("Sam", "member");
  workspace = first(
    await db
      .insert(workspaces)
      .values({
        publicId: generateUID(),
        name: "Questions",
        slug: generateUID(),
        createdAt: new Date(),
      })
      .returning({ id: workspaces.id, publicId: workspaces.publicId }),
  );
  ada = await joinAda();
  max = await joinMax();
  sam = await joinSam();
  bo = await addAgent(ada.id, "Bo");
  cy = await addAgent(max.id, "Cy");
});

beforeEach(async () => {
  boardPublicId = (
    await boardService.create({
      name: `Board ${generateUID()}`,
      workspacePublicId: workspace.publicId,
      lists: [],
      labels: [],
      userId: ada.id,
    })
  ).publicId;
  const { id } = first(
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId)),
  );
  await db.insert(boardMembers).values({
    boardId: id,
    workspaceMemberId: max.memberId,
    createdBy: ada.id,
  });
  page = (
    await tabs.createPage({
      boardPublicId,
      name: "Plan",
      content: "# Plan\n\nWe sell bread bags.",
      userId: ada.id,
    })
  ).publicId;
});

afterEach(async () => {
  setAgentReader(() => undefined);
  await db.delete(boards).where(eq(boards.publicId, boardPublicId));
});

const choice: AskQuestionDto = {
  kind: "choose",
  title: "How many bakeries should we start with?",
  reason: "Three matches the stock we have.",
  next: "I write to them today.",
  options: [{ label: "Three", isSuggested: true }, { label: "Five" }],
};
const approval: AskQuestionDto = {
  kind: "approve",
  title: "Send this email?",
  reason: "They asked for it.",
  next: "It goes out today.",
  content: "Hello, here are our prices.",
};

const ask = (input: Partial<AskQuestionDto> = {}, agent = bo) =>
  as(agent, () =>
    questions.ask({
      ...choice,
      ...input,
      pagePublicId: page,
      userId: agent.userId,
    }),
  );
const respond = (
  question: { publicId: string; revision: number },
  response: RespondToQuestionDto["response"],
  userId = ada.id,
) =>
  questions.respond({
    questionPublicId: question.publicId,
    revision: question.revision,
    response,
    userId,
  });
const revise = (publicId: string, input: ReviseQuestionDto, agent = bo) =>
  as(agent, () =>
    questions.revise({
      ...input,
      questionPublicId: publicId,
      userId: agent.userId,
    }),
  );
const note = (
  publicId: string,
  type: QuestionNoteDto["type"],
  text?: string,
  agent = bo,
) =>
  as(agent, () =>
    questions.addNote({
      questionPublicId: publicId,
      type,
      text,
      userId: agent.userId,
    }),
  );
const asked = (agent = bo) =>
  as(agent, () => questions.getAsked(agent.userId)).then(
    ({ results }) => results,
  );
const contentOf = async () =>
  (await tabs.getPage({ pagePublicId: page, userId: ada.id })).content;

describe("asking", () => {
  it("puts the question on the page, for the agent's person", async () => {
    const question = await ask({ after: "Plan" });
    expect(await contentOf()).toBe(
      `# Plan\n\n${questionBlock(question.publicId)}\n\nWe sell bread bags.`,
    );
    expect(question).toMatchObject({
      status: "open",
      revision: 1,
      isMine: true,
      people: [{ name: "Ada", image: null, isYou: true }],
      askedBy: { name: "Ada", agent: { name: "Bo" } },
    });
  });

  it("refuses one that isn't ready, and leaves nothing behind", async () => {
    await expect(ask({ reason: "", next: "" })).rejects.toThrow(/reason.*next/);
    await expect(ask({ options: [{ label: "Three" }] })).rejects.toThrow(
      /two options/,
    );
    await expect(
      ask({ options: [{ label: "Three" }, { label: "Five" }] }),
    ).rejects.toThrow(/isSuggested/);
    await expect(ask({ ...approval, content: "" })).rejects.toThrow(/content/);
    await expect(ask({ after: "Nowhere" })).rejects.toThrow(/Nowhere/);
    expect(
      (await questions.getForPage({ pagePublicId: page, userId: ada.id }))
        .results,
    ).toEqual([]);
  });

  it("lets a person keep it short, but not leave out who it is for", async () => {
    const own = { kind: "write", title: "Which one?" } as const;
    await expect(
      questions.ask({ ...own, pagePublicId: page, userId: ada.id }),
    ).rejects.toThrow(/who/);
    const question = await questions.ask({
      ...own,
      people: [max.member],
      isPlaced: true,
      pagePublicId: page,
      userId: ada.id,
    });
    expect(question.askedBy).toMatchObject({ name: "Ada", agent: null });
    expect(await contentOf()).not.toContain(question.publicId);
  });

  it("refuses people who could never see it", async () => {
    await expect(ask({ people: [sam.member] })).rejects.toThrow(
      /Sam can't open this board/,
    );
  });

  it("stops an agent that asks too much", async () => {
    for (let i = 0; i < 15; i++) await ask({ title: `Question ${i}` });
    await expect(ask()).rejects.toThrow(/15 questions/);
    // Someone else still has room.
    await ask({ people: [max.member] });
  });

  it("doesn't let it get around that by changing its questions", async () => {
    const back = await ask({ title: "Sent back" });
    await respond(back, { type: "send_back", reason: "more_info" });
    const other = await ask({ people: [max.member] });
    const open = [];
    for (let i = 0; i < 15; i++) open.push(await ask({ title: `No. ${i}` }));
    await expect(
      revise(back.publicId, { reason: "Better now." }),
    ).rejects.toThrow(/15 questions/);
    await expect(
      revise(other.publicId, { people: [ada.member] }),
    ).rejects.toThrow(/15 questions/);
    // One that is open already takes no extra room.
    await revise(first(open).publicId, { reason: "Better now." });
  });
});

describe("answering", () => {
  it("keeps the choice as it was worded, and tells the agent", async () => {
    const question = await ask();
    const answered = await respond(question, {
      type: "answer",
      choices: [0],
      text: "but not downtown",
    });
    expect(answered).toMatchObject({
      status: "answered",
      answer: {
        choices: ["Three"],
        text: "but not downtown",
        by: { name: "Ada", agent: null },
      },
    });
    expect(await asked()).toMatchObject([
      { publicId: question.publicId, hasNews: true },
    ]);

    await note(question.publicId, "understood", "Three, skip downtown");
    expect(await asked()).toEqual([]);
  });

  it("takes an answer of their own, and refuses an empty one", async () => {
    const question = await ask();
    await expect(
      respond(question, { type: "answer", choices: [] }),
    ).rejects.toThrow(/Choose an option/);
    await expect(
      respond(question, { type: "answer", choices: [0, 1] }),
    ).rejects.toThrow(/Only one/);
    await expect(
      respond(question, { type: "answer", choices: [7] }),
    ).rejects.toThrow(/no such option/);
    expect(
      (await respond(question, { type: "answer", text: "None yet" })).answer,
    ).toMatchObject({ choices: [], text: "None yet" });
  });

  it("checks a number and a date, but takes words as well", async () => {
    const write = { kind: "write", options: undefined } as const;
    const number = await ask({ ...write, input: "number" });
    await expect(
      respond(number, { type: "answer", value: "lots" }),
    ).rejects.toThrow(/number/);
    expect(
      (await respond(number, { type: "answer", value: "28.5" })).answer?.value,
    ).toBe("28.5");
    const date = await ask({ ...write, input: "date" });
    await expect(
      respond(date, { type: "answer", value: "2027-02-31" }),
    ).rejects.toThrow(/date/);
    expect(
      (await respond(date, { type: "answer", text: "Not before spring" }))
        .answer,
    ).toMatchObject({ value: null, text: "Not before spring" });
  });

  it("is only for the people it was asked", async () => {
    const question = await ask();
    await expect(
      respond(question, { type: "answer", choices: [0] }, max.id),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      respond(question, { type: "answer", choices: [0] }, sam.id),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("is settled by the first of them, who can still change it", async () => {
    const question = await ask({ people: [ada.member, max.member] });
    await respond(question, { type: "answer", choices: [0] }, max.id);
    await expect(
      respond(question, { type: "answer", choices: [1] }),
    ).rejects.toThrow(/Max already answered/);
    await note(question.publicId, "understood", "Three");

    const changed = await respond(
      question,
      { type: "answer", choices: [1] },
      max.id,
    );
    expect(changed.answer?.choices).toEqual(["Five"]);
    expect(
      changed.events
        .filter(({ type }) => type === "answered")
        .map(({ choices }) => choices),
    ).toEqual([["Three"], ["Five"]]);
    expect(await asked()).toHaveLength(1);
  });
});

describe("approving", () => {
  it("counts for exactly what was approved", async () => {
    const question = await ask({ ...approval, options: undefined });
    const approved = await respond(question, {
      type: "answer",
      outcome: "approved",
    });
    expect(approved.answer?.outcome).toBe("approved");

    const changed = await revise(question.publicId, {
      content: "Hello, here are our new prices.",
    });
    expect(changed).toMatchObject({ status: "open", answer: null });
    expect(changed.events.at(-1)?.asked?.content).toBe(approval.content);
    // What they read before it changed can't be approved any more.
    await expect(
      respond(question, { type: "answer", outcome: "approved" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("asks what has to change, and can't be left to the agent", async () => {
    const question = await ask({ ...approval, options: undefined });
    await expect(
      respond(question, { type: "answer", outcome: "changes" }),
    ).rejects.toThrow(/what has to change/);
    await expect(
      respond(question, { type: "send_back", reason: "you_decide" }),
    ).rejects.toThrow(/can't be sent back/);
    await expect(
      note(question.publicId, "decided", "I approve it"),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("sending back", () => {
  it("comes back better, and after twice only as an open question", async () => {
    let question = await ask();
    for (const label of ["Four", "Six"]) {
      const back = await respond(question, {
        type: "send_back",
        reason: "wrong_question",
        text: "Ask about stock",
      });
      expect(back).toMatchObject({
        status: "back",
        sentBack: { reason: "wrong_question", text: "Ask about stock" },
      });
      if (label === "Four")
        question = await revise(question.publicId, {
          options: [{ label, isSuggested: true }, { label: "Five" }],
        });
    }
    await expect(
      revise(question.publicId, { title: "How many then?" }),
    ).rejects.toThrow(/sent back 2 times/);
    expect(
      await revise(question.publicId, {
        kind: "write",
        title: "What should I know about our stock?",
      }),
    ).toMatchObject({ status: "open", options: [] });
  });

  it("lets the agent decide only when told to, and be overruled", async () => {
    const question = await ask();
    await expect(
      note(question.publicId, "decided", "Three"),
    ).rejects.toMatchObject({ status: 403 });
    await respond(question, { type: "send_back", reason: "you_decide" });
    expect(await note(question.publicId, "decided", "Three")).toMatchObject({
      status: "answered",
      answer: { text: "Three", by: { agent: { name: "Bo" } } },
    });
    expect(
      (await respond(question, { type: "answer", choices: [1] })).answer
        ?.choices,
    ).toEqual(["Five"]);
  });
});

describe("handing on and putting away", () => {
  it("goes to somebody else, who then is the one to answer", async () => {
    const question = await ask();
    await expect(
      respond(question, { type: "pass_on", people: [ada.member] }),
    ).rejects.toThrow(/somebody else/);
    const passed = await respond(question, {
      type: "pass_on",
      people: [max.member],
    });
    expect(passed.people).toEqual([
      { name: "Max", image: "https://example.com/max.png", isYou: false },
    ]);
    expect(passed.events.at(-1)?.passedTo).toEqual(["Max"]);
    await respond(question, { type: "answer", choices: [0] }, max.id);
  });

  it("is away for one person until they say, or it changes", async () => {
    const question = await ask({ people: [ada.member, max.member] });
    expect(
      (await respond(question, { type: "later", until: "2030-01-01" }))
        .laterUntil,
    ).toBe("2030-01-01");
    const get = (userId: string) =>
      questions.get({ questionPublicId: question.publicId, userId });
    expect((await get(max.id)).laterUntil).toBeNull();
    await revise(question.publicId, { title: "How many?" });
    expect((await get(ada.id)).laterUntil).toBeNull();
  });
});

describe("whose question it is", () => {
  it("keeps other agents from changing it, but not from a remark", async () => {
    const question = await ask();
    await expect(
      revise(question.publicId, { title: "Mine now" }, cy),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      note(question.publicId, "withdrawn", undefined, cy),
    ).rejects.toMatchObject({ status: 403 });
    await note(question.publicId, "comment", "We have stock for four", cy);
    expect(await asked()).toMatchObject([{ hasNews: true }]);
    expect(await asked(cy)).toEqual([]);
  });

  it("ends when it is withdrawn", async () => {
    const question = await ask();
    await note(question.publicId, "withdrawn");
    await expect(
      respond(question, { type: "answer", choices: [0] }),
    ).rejects.toThrow(/withdrawn/);
    expect(await asked()).toEqual([]);
  });
});

describe("remarks", () => {
  it("stay with those who may read comments", async () => {
    const question = await ask({ people: [max.member] });
    await note(question.publicId, "comment", "Only three have replied.");
    const seen = async () =>
      (
        await questions.get({
          questionPublicId: question.publicId,
          userId: max.id,
        })
      ).events.map(({ type }) => type);
    expect(await seen()).toContain("comment");
    await db.insert(workspaceMemberPermissions).values({
      workspaceMemberId: max.memberId,
      permission: "comment:view",
      granted: false,
    });
    try {
      expect(await seen()).not.toContain("comment");
      const [listed] = (
        await questions.getForPage({ pagePublicId: page, userId: max.id })
      ).results;
      expect(listed?.events.map(({ type }) => type)).not.toContain("comment");
    } finally {
      await db
        .delete(workspaceMemberPermissions)
        .where(eq(workspaceMemberPermissions.workspaceMemberId, max.memberId));
    }
  });
});

describe("the page around it", () => {
  const save = async (content: string, agent?: CurrentAgent) => {
    const before = await tabs.getPage({ pagePublicId: page, userId: ada.id });
    const work = () =>
      tabs.savePage({
        pagePublicId: page,
        content,
        basedOn: before.version?.publicId ?? null,
        userId: ada.id,
      });
    return agent ? as(agent, work) : work();
  };

  it("keeps an agent from losing an open question", async () => {
    const question = await ask();
    await expect(save("# New plan", bo)).rejects.toThrow(question.title);
    await save(`# New plan\n\n${questionBlock(question.publicId)}`, bo);
    await respond(question, { type: "answer", choices: [0] });
    await save("# Newer plan", bo);
  });

  it("keeps an agent from losing one by going back to an old text", async () => {
    await save("# Before");
    const question = await ask();
    const [, before] = (
      await tabs.getPageVersions({ pagePublicId: page, userId: ada.id })
    ).results;
    if (!before) throw new Error("Expected an older version");
    const restore = () =>
      tabs.restorePageVersion({
        pagePublicId: page,
        versionPublicId: before.publicId,
        userId: ada.id,
      });
    await expect(as(bo, restore)).rejects.toThrow(question.title);
    await restore();
    expect(await contentOf()).not.toContain(question.publicId);
  });

  it("lets a person take one off, which then says so", async () => {
    const question = await ask();
    await save("# New plan");
    expect(
      (await questions.getForPage({ pagePublicId: page, userId: ada.id }))
        .results,
    ).toMatchObject([{ publicId: question.publicId, isOnPage: false }]);
  });

  it("leaves questions out of a copy", async () => {
    await ask();
    const copy = await tabs.createPage({
      boardPublicId,
      name: "Copy",
      copyOf: page,
      userId: ada.id,
    });
    expect(copy.content).toBe("# Plan\n\nWe sell bread bags.");
    expect(questionIdsIn(await contentOf())).toHaveLength(1);
  });
});

describe("decisions", () => {
  const find = async (q?: string, userId = ada.id) =>
    (
      await questions.getDecisions({
        workspacePublicId: workspace.publicId,
        q,
        userId,
      })
    ).results.map(({ title }) => title);

  it("finds what was settled by the words in it, where they may look", async () => {
    const question = await ask();
    await ask({ title: "Which bakeries first?" });
    expect(await find()).toEqual([]);
    await respond(question, {
      type: "answer",
      choices: [0],
      text: "skip downtown",
    });

    expect(await find()).toEqual([question.title]);
    expect(await find("How many bakeries do we start with")).toHaveLength(1);
    expect(await find("bakery")).toHaveLength(1);
    expect(await find("downt")).toHaveLength(1);
    expect(await find("What color is the label on the jar?")).toEqual([]);
    expect(await find(undefined, max.id)).toHaveLength(1);
    expect(await find(undefined, sam.id)).toEqual([]);
  });
});
