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
  boardMembers,
  boards,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { AskQuestionDto } from "../../question/dto/question.dto.js";
import { db } from "../../../common/session.util.js";
import { BoardMemberService } from "../../board-member/board-member.service.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { CardService } from "../../card/card.service.js";
import { ChecklistService } from "../../checklist/checklist.service.js";
import { LabelService } from "../../label/label.service.js";
import { ListService } from "../../list/list.service.js";
import { QuestionService } from "../../question/question.service.js";
import { WorkspaceService } from "../../workspace/workspace.service.js";
import { ForYouService } from "../for-you.service.js";

// Runs against the test database with real permission checks.

const forYou = new ForYouService();
const tabs = new BoardTabService();
const questions = new QuestionService(tabs);
const boardService = new BoardService();
const boardMemberService = new BoardMemberService();
const cardService = new CardService();
const checklists = new ChecklistService();
const lists = new ListService();
const workspaceService = new WorkspaceService();

type Role = "admin" | "member" | "guest";
interface Person {
  id: string;
  name: string;
  member: string;
  memberId: number;
}
let ada: Person; // admin
let ben: Person; // another admin
let max: Person; // a member, on the board
let gus: Person; // a guest
let workspace: { id: number; publicId: string };
let board: { publicId: string; id: number; list: string };

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

async function newWorkspace() {
  return first(
    await db
      .insert(workspaces)
      .values({ publicId: generateUID(), name: "Home", slug: generateUID() })
      .returning({ id: workspaces.id, publicId: workspaces.publicId }),
  );
}

async function join(person: { id: string }, role: Role, workspaceId: number) {
  return first(
    await db
      .insert(workspaceMembers)
      .values({
        publicId: generateUID(),
        email: `${person.id}@example.com`,
        userId: person.id,
        workspaceId,
        createdBy: person.id,
        role,
        status: "active",
      })
      .returning({
        memberId: workspaceMembers.id,
        member: workspaceMembers.publicId,
      }),
  );
}

async function addPerson(name: string, role: Role): Promise<Person> {
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    name,
    email: `${id}@example.com`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return { id, name, ...(await join({ id }, role, workspace.id)) };
}

async function addBoard(people: Person[]) {
  const { publicId } = await boardService.create({
    name: `Board ${generateUID()}`,
    workspacePublicId: workspace.publicId,
    lists: ["To do"],
    labels: [],
    userId: ada.id,
  });
  const { id } = first(
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, publicId)),
  );
  if (people.length)
    await db.insert(boardMembers).values(
      people.map(({ memberId }) => ({
        boardId: id,
        workspaceMemberId: memberId,
        createdBy: ada.id,
      })),
    );
  const detail = await boardService.byId({
    boardPublicId: publicId,
    cardView: "summary",
    userId: ada.id,
  });
  return { publicId, id, list: first(detail.lists).publicId };
}

async function agentOf(
  person: Person,
  limits: Partial<CurrentAgent> = {},
): Promise<CurrentAgent> {
  const agent = first(
    await db
      .insert(agents)
      .values({
        publicId: generateUID(),
        userId: person.id,
        name: `${person.name}'s`,
        otherWorkspaces: "all",
      })
      .returning({ id: agents.id }),
  );
  const connection = first(
    await db
      .insert(agentConnections)
      .values({
        publicId: generateUID(),
        agentId: agent.id,
        tool: "other",
        profile: generateUID(),
      })
      .returning({ id: agentConnections.id }),
  );
  return {
    userId: person.id,
    agentId: agent.id,
    connectionId: connection.id,
    name: `${person.name}'s`,
    tool: "other",
    otherWorkspaces: "all",
    workspaces: new Map(),
    boardIds: new Set(),
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
    ...limits,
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

const open = (viewer: Person, whose?: Person) =>
  forYou.open({
    workspacePublicId: workspace.publicId,
    memberPublicId: whose?.member,
    userId: viewer.id,
  });
const areaOf = async (person: Person) => {
  const { boardPublicId } = await open(person);
  const { id } = first(
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId)),
  );
  return { publicId: boardPublicId, id };
};
const tasksOf = async (person: Person, viewer = person, timeZone = "UTC") =>
  forYou.getTasks({
    boardPublicId: (await open(viewer, person)).boardPublicId,
    timeZone,
    userId: viewer.id,
  });
const countsOf = async (person: Person) =>
  (await forYou.getCounts({ timeZone: "UTC", userId: person.id })).results.find(
    ({ workspacePublicId }) => workspacePublicId === workspace.publicId,
  );
const addPage = (boardPublicId: string, name: string, by: Person) =>
  tabs.createPage({ boardPublicId, name, content: name, userId: by.id });

const inDays = (days: number) => {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
};
const addCard = (
  title: string,
  people: Person[],
  dueDate: Date | null = null,
  list = board.list,
) =>
  cardService.create({
    title,
    description: "",
    listPublicId: list,
    labelPublicIds: [],
    memberPublicIds: people.map(({ member }) => member),
    position: "end",
    dueDate,
    userId: ada.id,
    userName: "Ada",
  });
const choice: AskQuestionDto = {
  kind: "choose",
  title: "How many?",
  reason: "Three is enough.",
  next: "I order them.",
  options: [{ label: "Three", isSuggested: true }, { label: "Five" }],
};

beforeAll(async () => {
  workspace = await newWorkspace();
  ada = await addPerson("Ada", "admin");
  ben = await addPerson("Ben", "admin");
  max = await addPerson("Max", "member");
  gus = await addPerson("Gus", "guest");
});

beforeEach(async () => {
  board = await addBoard([max]);
});

afterEach(async () => {
  vi.useRealTimers();
  setAgentReader(() => undefined);
  await db.delete(boards).where(eq(boards.workspaceId, workspace.id));
});

describe("an area", () => {
  it("is there from the first time it is opened, once", async () => {
    const [one, two] = await Promise.all([open(max), open(max)]);
    expect(one.boardPublicId).toBe(two.boardPublicId);
    expect(one.person).toMatchObject({ name: "Max", isYou: true });

    const detail = await boardService.byId({
      boardPublicId: one.boardPublicId,
      cardView: "summary",
      userId: max.id,
    });
    expect(detail.forYou).toMatchObject({ name: "Max", isYou: true });
    expect(detail.tabs).toEqual([
      expect.objectContaining({ publicId: "tasks", type: "tasks", name: null }),
    ]);
  });

  it("follows the name of whose it is", async () => {
    const area = await areaOf(gus);
    await db.update(users).set({ name: "Gusto" }).where(eq(users.id, gus.id));
    await open(gus);
    await db.update(users).set({ name: "Gus" }).where(eq(users.id, gus.id));
    const { name } = first(
      await db
        .select({ name: boards.name })
        .from(boards)
        .where(eq(boards.id, area.id)),
    );
    expect(name).toBe("For you (Gusto)");
  });

  it("is one per workspace", async () => {
    const other = await newWorkspace();
    await join(max, "member", other.id);
    const there = await forYou.open({
      workspacePublicId: other.publicId,
      userId: max.id,
    });
    expect(there.boardPublicId).not.toBe((await open(max)).boardPublicId);
  });

  it("lets everyone write in their own, guests too", async () => {
    for (const person of [max, gus]) {
      const area = await areaOf(person);
      const page = await addPage(area.publicId, "Notes", person);
      const saved = await tabs.savePage({
        pagePublicId: page.publicId,
        content: "More",
        basedOn: page.version?.publicId ?? null,
        userId: person.id,
      });
      expect(saved.content).toBe("More");
      await tabs.addComment({
        pagePublicId: page.publicId,
        comment: "Mine",
        userId: person.id,
      });
      await tabs.updateTab({
        boardPublicId: area.publicId,
        tab: page.publicId,
        isDefault: true,
        afterTab: "tasks",
        userId: person.id,
      });
      const { results } = await tabs.getTabs({
        boardPublicId: area.publicId,
        userId: person.id,
      });
      expect(results.map(({ type }) => type)).toEqual(["tasks", "page"]);
      expect(results[1]?.isDefault).toBe(true);
    }
  });

  it("gives a guest no more on other boards", async () => {
    const on = await addBoard([gus]);
    await areaOf(gus);
    await expect(addPage(on.publicId, "Notes", gus)).rejects.toMatchObject({
      status: 403,
    });
    const page = await addPage(on.publicId, "Notes", ada);
    await expect(
      tabs.savePage({
        pagePublicId: page.publicId,
        content: "Mine now",
        basedOn: page.version?.publicId ?? null,
        userId: gus.id,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("keeps My tasks as it is", async () => {
    const area = await areaOf(max);
    const on = { boardPublicId: area.publicId, tab: "tasks", userId: max.id };
    await expect(tabs.updateTab({ ...on, name: "Mine" })).rejects.toThrow(
      /can't be renamed/,
    );
    await expect(tabs.removeTab(on)).rejects.toThrow(/Only a page/);
    await expect(
      tabs.updateTab({ ...on, tab: "board", isDefault: true }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      tabs.updateTab({
        ...on,
        boardPublicId: board.publicId,
        isDefault: true,
        userId: ada.id,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("who can open an area", () => {
  it("is its owner and the workspace's admins", async () => {
    const area = await areaOf(max);
    const page = await addPage(area.publicId, "Private", max);
    const read = (person: Person) =>
      Promise.all([
        boardService.byId({
          boardPublicId: area.publicId,
          cardView: "summary",
          userId: person.id,
        }),
        tabs.getPage({ pagePublicId: page.publicId, userId: person.id }),
        forYou.getTasks({
          boardPublicId: area.publicId,
          timeZone: "UTC",
          userId: person.id,
        }),
      ]);

    const [detail, text, tasks] = await read(ada);
    expect(detail.forYou).toMatchObject({ name: "Max", isYou: false });
    expect(text.content).toBe("Private");
    expect(tasks.person.isYou).toBe(false);

    const sam = await addPerson("Sam", "member");
    for (const person of [sam, gus]) {
      await expect(open(person, max)).rejects.toMatchObject({ status: 403 });
      for (const attempt of [
        () => tabs.getPage({ pagePublicId: page.publicId, userId: person.id }),
        () => tabs.getTabs({ boardPublicId: area.publicId, userId: person.id }),
        () =>
          forYou.getTasks({
            boardPublicId: area.publicId,
            timeZone: "UTC",
            userId: person.id,
          }),
        () =>
          boardService.byId({
            boardPublicId: area.publicId,
            cardView: "summary",
            userId: person.id,
          }),
      ])
        await expect(attempt()).rejects.toMatchObject({ status: 404 });
    }
  });

  it("isn't an admin of another workspace, or someone who left", async () => {
    const other = await newWorkspace();
    const eve = { ...max, ...(await join(ben, "admin", other.id)) };
    const zoe = await addPerson("Zoe", "admin");
    const area = await areaOf(zoe);
    await db
      .update(workspaceMembers)
      .set({ deletedAt: new Date() })
      .where(eq(workspaceMembers.id, zoe.memberId));
    await expect(open(zoe)).rejects.toMatchObject({ status: 403 });
    await expect(
      tabs.getTabs({ boardPublicId: area.publicId, userId: zoe.id }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(open(ada, zoe)).rejects.toMatchObject({ status: 404 });
    // A member of another workspace isn't found in this one.
    await expect(open(ada, eve)).rejects.toMatchObject({ status: 404 });
  });

  it("lists everyone to an admin, and only yourself to the rest", async () => {
    await open(max);
    const people = async (person: Person) =>
      (
        await forYou.getPeople({
          workspacePublicId: workspace.publicId,
          userId: person.id,
        })
      ).results;
    const all = await people(ada);
    expect(all.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["Ada", "Ben", "Max", "Gus"]),
    );
    expect(all.find(({ name }) => name === "Max")?.boardPublicId).toBeTruthy();
    expect(all.find(({ name }) => name === "Gus")?.boardPublicId).toBeNull();
    expect(await people(max)).toEqual([
      expect.objectContaining({ name: "Max", isYou: true }),
    ]);
  });
});

describe("an admin in someone's area", () => {
  it("writes under their own name", async () => {
    const area = await areaOf(max);
    const page = await addPage(area.publicId, "For Max", ada);
    expect(page.version?.savedBy).toMatchObject({ name: "Ada", agent: null });
  });

  it("can't answer for them", async () => {
    const area = await areaOf(max);
    const page = await addPage(area.publicId, "Plan", ada);
    const question = await questions.ask({
      ...choice,
      people: [max.member],
      pagePublicId: page.publicId,
      userId: ada.id,
    });
    const answer = (person: Person) =>
      questions.respond({
        questionPublicId: question.publicId,
        revision: question.revision,
        response: { type: "answer", choices: [1] },
        userId: person.id,
      });
    await expect(answer(ada)).rejects.toMatchObject({ status: 403 });
    await expect(answer(ben)).rejects.toMatchObject({ status: 403 });
    expect(await answer(max)).toMatchObject({
      status: "answered",
      answer: { by: { name: "Max" } },
    });
  });
});

describe("agents", () => {
  it("of an admin can build pages for others, marked as theirs", async () => {
    const bo = await agentOf(ada);
    await as(bo, async () => {
      const { boardPublicId } = await open(ada, max);
      const page = await addPage(boardPublicId, "Briefing", ada);
      expect(page.version?.savedBy).toMatchObject({
        name: "Ada",
        agent: { name: "Ada's" },
      });
      const { results } = await forYou.getPeople({
        workspacePublicId: workspace.publicId,
        userId: ada.id,
      });
      expect(results.length).toBeGreaterThan(3);
    });
  });

  it("of a member only reach their own person's", async () => {
    await areaOf(ada);
    const cy = await agentOf(max);
    await as(cy, async () => {
      await expect(open(max)).resolves.toBeTruthy();
      await expect(open(max, ada)).rejects.toMatchObject({ status: 403 });
    });
  });

  it("with only some boards reach no area they weren't given", async () => {
    const mine = await areaOf(ada);
    const his = await areaOf(max);
    const page = await addPage(his.publicId, "Private", max);
    const only = (boardIds: number[]) =>
      agentOf(ada, {
        workspaces: new Map([[workspace.id, "boards"]]),
        boardIds: new Set(boardIds),
      });
    await as(await only([board.id]), async () => {
      await expect(open(ada)).rejects.toMatchObject({ status: 403 });
      await expect(open(ada, max)).rejects.toMatchObject({ status: 403 });
      // Nor make one there that nobody opened yet.
      await expect(open(ada, gus)).rejects.toMatchObject({ status: 403 });
      await expect(
        tabs.getPage({ pagePublicId: page.publicId, userId: ada.id }),
      ).rejects.toMatchObject({ status: 404 });
      const { results } = await forYou.getPeople({
        workspacePublicId: workspace.publicId,
        userId: ada.id,
      });
      expect(results).toEqual([]);
    });
    await as(await only([board.id, his.id]), async () => {
      await expect(open(ada, max)).resolves.toMatchObject({
        boardPublicId: his.publicId,
      });
      await expect(
        tabs.getTabs({ boardPublicId: mine.publicId, userId: ada.id }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  it("without access to the workspace get nothing", async () => {
    const area = await areaOf(ada);
    const out = await agentOf(ada, {
      workspaces: new Map([[workspace.id, "none"]]),
    });
    await as(out, async () => {
      await expect(open(ada)).rejects.toMatchObject({ status: 403 });
      await expect(
        tabs.getTabs({ boardPublicId: area.publicId, userId: ada.id }),
      ).rejects.toMatchObject({ status: 403 });
      expect(await countsOf(ada)).toBeUndefined();
    });
  });

  it("only see tasks on boards they reach", async () => {
    const other = await addBoard([]);
    await addCard("Here", [ada]);
    await addCard("There", [ada], null, other.list);
    const area = await areaOf(ada);
    const bo = await agentOf(ada, {
      workspaces: new Map([[workspace.id, "boards"]]),
      boardIds: new Set([board.id, area.id]),
    });
    const { tasks } = await as(bo, () => tasksOf(ada));
    expect(tasks.map(({ title }) => title)).toEqual(["Here"]);
    expect((await tasksOf(ada)).tasks).toHaveLength(2);
  });
});

describe("where boards are", () => {
  it("doesn't list areas, not even to admins", async () => {
    const mine = await areaOf(ada);
    const his = await areaOf(max);
    for (const person of [ada, max])
      for (const archived of [false, true]) {
        const ids = (
          await boardService.all({
            workspacePublicId: workspace.publicId,
            archived,
            userId: person.id,
          })
        ).map(({ publicId }) => publicId);
        expect(ids).not.toContain(mine.publicId);
        expect(ids).not.toContain(his.publicId);
      }
  });

  it("only finds your own pages in a search", async () => {
    const word = `Zebra${generateUID()}`;
    const his = await areaOf(max);
    await addPage(his.publicId, `${word} his`, max);
    await addPage((await areaOf(ada)).publicId, `${word} mine`, ada);
    await addPage(board.publicId, `${word} ours`, ada);
    const find = async (person: Person, query: string) =>
      (
        await workspaceService.search({
          workspacePublicId: workspace.publicId,
          query,
          limit: 50,
          userId: person.id,
        })
      ).results.map(({ title }) => title);
    expect((await find(ada, word)).sort()).toEqual([
      `${word} mine`,
      `${word} ours`,
    ]);
    expect((await find(max, word)).sort()).toEqual([
      `${word} his`,
      `${word} ours`,
    ]);
    expect(await find(ada, "For you")).toEqual([]);
  });

  it("refuses what would share, move or fill an area", async () => {
    const area = await areaOf(max);
    const page = await addPage(area.publicId, "Notes", max);
    const other = await newWorkspace();
    await join(ada, "admin", other.id);
    const on = { boardPublicId: area.publicId, userId: ada.id };
    for (const attempt of [
      () => boardService.update({ ...on, name: "Ours" }),
      () => boardService.update({ ...on, visibility: "public" }),
      () => boardService.update({ ...on, isArchived: true }),
      () => boardService.delete(on),
      () =>
        boardService.move({ ...on, targetWorkspacePublicId: other.publicId }),
      () =>
        boardService.create({
          name: "Copy",
          workspacePublicId: workspace.publicId,
          lists: [],
          labels: [],
          sourceBoardPublicId: area.publicId,
          userId: ada.id,
        }),
      () => lists.create({ ...on, name: "To do" }),
      () =>
        new LabelService().create({ ...on, name: "Red", colourCode: "#f00" }),
      () =>
        boardMemberService.add({
          ...on,
          workspaceMemberPublicId: gus.member,
          role: "member",
        }),
      () =>
        boardMemberService.remove({
          ...on,
          workspaceMemberPublicId: max.member,
        }),
      () => tabs.updateTab({ ...on, tab: page.publicId, isPublic: true }),
    ])
      await expect(attempt()).rejects.toMatchObject({ status: 400 });
    await expect(
      boardService.update({
        ...on,
        background: { type: "colour", key: "blue" },
        userId: max.id,
      }),
    ).resolves.toBeTruthy();
  });
});

describe("My tasks", () => {
  it("has what has their name on it and isn't done", async () => {
    const late = await addCard("Late", [max], inDays(-2));
    await addCard("Someday", [max]);
    await addCard("Not mine", [ada], inDays(0));
    const done = await addCard("Done", [max], inDays(-1));
    await cardService.update({
      cardPublicId: done.publicId,
      completed: true,
      userId: ada.id,
      userName: "Ada",
    });
    const shared = await addCard("Shared", [ada], inDays(3));
    const checklist = await checklists.create({
      cardPublicId: shared.publicId,
      name: "Steps",
      userId: ada.id,
    });
    const step = (title: string, dueDate: Date | null = null) =>
      checklists.createItem({
        checklistPublicId: checklist.publicId,
        title,
        memberPublicId: max.member,
        dueDate,
        userId: ada.id,
      });
    await step("Call", inDays(0));
    await step("Write");

    const { tasks, canCheckOff, person } = await tasksOf(max);
    expect(person).toMatchObject({ name: "Max", isYou: true });
    expect(canCheckOff).toBe(true);
    expect(tasks.map(({ type, title }) => `${type} ${title}`)).toEqual([
      "card Late",
      "step Call",
      // Due when its card is.
      "step Write",
      "card Someday",
    ]);
    expect(tasks[0]).toMatchObject({
      publicId: late.publicId,
      card: { listName: "To do" },
      board: { publicId: board.publicId },
    });
    expect(tasks[2]?.card.title).toBe("Shared");
    expect(await countsOf(max)).toMatchObject({ late: 1, today: 1, pages: 0 });

    await checklists.updateItem({
      checklistItemPublicId: tasks[1]?.publicId ?? "",
      completed: true,
      userId: max.id,
    });
    expect((await tasksOf(max)).tasks).toHaveLength(3);
  });

  it("leaves out cards in a list that holds information", async () => {
    const note = await addCard("Note", [max]);
    await lists.update({
      listPublicId: board.list,
      showDone: false,
      userId: ada.id,
    });
    const checklist = await checklists.create({
      cardPublicId: note.publicId,
      name: "Steps",
      userId: ada.id,
    });
    await checklists.createItem({
      checklistPublicId: checklist.publicId,
      title: "Still a step",
      memberPublicId: max.member,
      userId: ada.id,
    });
    expect((await tasksOf(max)).tasks.map(({ title }) => title)).toEqual([
      "Still a step",
    ]);
  });

  it("leaves out boards they can't open, and archived ones", async () => {
    await addCard("Mine", [max]);
    await db.delete(boardMembers).where(eq(boardMembers.boardId, board.id));
    expect((await tasksOf(max)).tasks).toEqual([]);
    expect((await tasksOf(max, ada)).tasks).toEqual([]);

    const old = await addBoard([max]);
    await addCard("Old", [max], null, old.list);
    await boardService.update({
      boardPublicId: old.publicId,
      isArchived: true,
      userId: ada.id,
    });
    expect((await tasksOf(max)).tasks).toEqual([]);
  });

  it("doesn't let a guest check off", async () => {
    expect((await tasksOf(gus)).canCheckOff).toBe(false);
    expect((await tasksOf(gus, ada)).canCheckOff).toBe(true);
  });

  it("goes by the day it is where they are", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2030-05-10T12:00:00Z"),
    });
    await addCard("Today", [max], new Date("2030-05-10T09:00:00Z"));
    const count = async (timeZone: string) =>
      (await forYou.getCounts({ timeZone, userId: max.id })).results.find(
        ({ workspacePublicId }) => workspacePublicId === workspace.publicId,
      );
    expect(await count("UTC")).toMatchObject({ late: 0, today: 1 });
    // Already the 11th there, and the card was due the evening before.
    expect(await count("Pacific/Kiritimati")).toMatchObject({
      late: 1,
      today: 0,
    });
  });
});

describe("pages that wait", () => {
  const ask = (page: string, people: Person[], title = "How many?") =>
    questions.ask({
      ...choice,
      title,
      people: people.map(({ member }) => member),
      pagePublicId: page,
      userId: ada.id,
    });
  const respond = (
    question: { publicId: string; revision: number },
    response: Parameters<QuestionService["respond"]>[0]["response"],
    person = max,
  ) =>
    questions.respond({
      questionPublicId: question.publicId,
      revision: question.revision,
      response,
      userId: person.id,
    });
  const answer = { type: "answer" as const, choices: [1] };

  it("has one row per page until all are answered", async () => {
    const page = await addPage(board.publicId, "Wholesale plan", ada);
    const two = await ask(page.publicId, [max], "Second?");
    const one = await questions.ask({
      ...choice,
      title: "First?",
      people: [max.member],
      pagePublicId: page.publicId,
      after: "Wholesale plan",
      userId: ada.id,
    });
    await ask(page.publicId, [ada], "Not for Max?");

    const { pages } = await tasksOf(max);
    expect(pages).toEqual([
      expect.objectContaining({
        publicId: page.publicId,
        name: "Wholesale plan",
        board: expect.objectContaining({
          publicId: board.publicId,
          isForYou: false,
        }) as unknown,
        // As they are on the page, not as they were asked.
        questionPublicIds: [one.publicId, two.publicId],
        askedBy: [{ name: "Ada", image: null, agent: null }],
      }),
    ]);
    expect((await countsOf(max))?.pages).toBe(1);

    await respond(one, answer);
    expect((await tasksOf(max)).pages[0]?.questionPublicIds).toEqual([
      two.publicId,
    ]);
    await respond(two, answer);
    expect((await tasksOf(max)).pages).toEqual([]);
    expect((await countsOf(max))?.pages).toBe(0);
  });

  it("keeps quiet about one put away, until that day", async () => {
    const page = await addPage(board.publicId, "Plan", ada);
    const question = await ask(page.publicId, [max, ada]);
    await respond(question, {
      type: "later",
      until: inDays(2).toISOString().slice(0, 10),
    });
    expect((await tasksOf(max)).pages).toEqual([]);
    // Only for whoever put it away.
    expect((await tasksOf(ada)).pages).toHaveLength(1);
    vi.useFakeTimers({ toFake: ["Date"], now: inDays(2) });
    expect((await tasksOf(max)).pages).toHaveLength(1);
  });

  it("says which agent asked, and for whom", async () => {
    const bo = await agentOf(ada);
    const area = await areaOf(max);
    await as(bo, async () => {
      const page = await addPage(area.publicId, "Briefing", ada);
      await ask(page.publicId, [max]);
    });
    const { pages } = await tasksOf(max);
    expect(pages[0]).toMatchObject({
      board: { isForYou: true },
      askedBy: [{ name: "Ada", agent: { name: "Ada's", tool: "other" } }],
    });
  });

  it("forgets one that was taken off its page", async () => {
    const page = await addPage(board.publicId, "Plan", ada);
    await ask(page.publicId, [max]);
    await tabs.savePage({
      pagePublicId: page.publicId,
      content: "Nothing to ask",
      basedOn:
        (await tabs.getPage({ pagePublicId: page.publicId, userId: ada.id }))
          .version?.publicId ?? null,
      userId: ada.id,
    });
    expect((await tasksOf(max)).pages).toEqual([]);
  });

  it("leaves out pages that were removed or can't be opened", async () => {
    const page = await addPage(board.publicId, "Plan", ada);
    await ask(page.publicId, [max]);
    await db.delete(boardMembers).where(eq(boardMembers.boardId, board.id));
    expect((await tasksOf(max)).pages).toEqual([]);
    await db.insert(boardMembers).values({
      boardId: board.id,
      workspaceMemberId: max.memberId,
      createdBy: ada.id,
    });
    expect((await tasksOf(max)).pages).toHaveLength(1);
    await tabs.removeTab({
      boardPublicId: board.publicId,
      tab: page.publicId,
      userId: ada.id,
    });
    expect((await tasksOf(max)).pages).toEqual([]);
  });
});
