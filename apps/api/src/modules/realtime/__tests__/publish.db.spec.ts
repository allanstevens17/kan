import type { Subscription } from "rxjs";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { setAgentReader } from "@kan/db/agent-context";
import * as agentRepo from "@kan/db/repository/agent.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import {
  agentConnections,
  boards,
  cards,
  lists,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import * as notifications from "@kan/server/utils/notifications";
import * as permissions from "@kan/server/utils/permissions";
import * as sharedUtils from "@kan/shared/utils";
import { widgetBlock } from "@kan/shared/widgets";

import { openBoardStream } from "../../../common/realtime.js";
import { db } from "../../../common/session.util.js";
import { AttachmentService } from "../../attachment/attachment.service.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { CardService } from "../../card/card.service.js";
import { ChecklistService } from "../../checklist/checklist.service.js";
import { LabelService } from "../../label/label.service.js";
import { ListService } from "../../list/list.service.js";
import { PageAgentNoteService } from "../../page-agent-note/page-agent-note.service.js";
import { PageAttachmentService } from "../../page-attachment/page-attachment.service.js";
import { PageUpkeepService } from "../../page-upkeep/page-upkeep.service.js";
import { PagesAreaService } from "../../pages-area/pages-area.service.js";
import { QuestionService } from "../../question/question.service.js";

const board = new BoardService();
const tab = new BoardTabService();
const pages = new PagesAreaService();
const list = new ListService();
const card = new CardService();
const label = new LabelService();
const checklist = new ChecklistService();
const attachment = new AttachmentService();
const question = new QuestionService(tab);
const pageAttachment = new PageAttachmentService(tab);
const agentNote = new PageAgentNoteService(tab);
const upkeep = new PageUpkeepService(tab);

// Every public method of the services that change boards. A new one has to be
// added to one of these, so it isn't forgotten.
const READS = {
  board: [
    "all",
    "archivedCards",
    "byId",
    "bySlug",
    "checkSlugAvailability",
    // Nobody is watching a board that doesn't exist yet.
    "create",
  ],
  tab: [
    "getTabs",
    "getRemovedTabs",
    "getPage",
    "getPageVersions",
    "getPageVersion",
    "getComments",
  ],
  // The first visit makes the area, which nobody is watching yet.
  pages: ["open", "getPlace"],
  list: ["get"],
  card: ["byId", "getActivities", "getComment"],
  label: ["byPublicId"],
  checklist: ["get"],
  attachment: ["generateUploadUrl"],
  pageAttachment: ["getForPage", "getText"],
  // Notes are read with their page.
  agentNote: [],
  upkeep: ["getMine"],
  question: ["get", "getForPage", "getAsked", "getDecisions"],
};
const PRIVATE = [
  "constructor",
  // Of the tab service
  "board",
  "editableBoard",
  "page",
  "comment",
  "list",
  "version",
  "assertQuestionsStay",
  "assertWidgetsWork",
  "markUpkeepDone",
  "assertHasTree",
  // Of the pages area service, and "place"
  "area",
  // Of the question service
  "find",
  "actor",
  "commentReader",
  "present",
  "presentAll",
  "change",
  "people",
  "assertRoomFor",
  "imageUrl",
  "assertPicturesAreThere",
  // Of the upkeep service
  "requireAgent",
  "place",
  "getEditableCard",
  "getViewableCard",
  "summary",
  "editableCard",
  "cardAndLabel",
  "cardAndMember",
  "coverAttachmentId",
  "clearLostStepOwners",
  "stepOwnersForCopy",
  "owner",
  "itemResponse",
  "agentsOnCard",
  "sendCardWebhook",
  "assertCanEditCard",
  "keyPrefix",
  "bucket",
  "saveAttachment",
  // Of the question service
  "attachments",
  // Of the page attachment service, and "present"
  "rights",
  "onPage",
  "save",
];

const newAgent = () =>
  agentRepo.create(db, userId, {
    name: null,
    otherWorkspaces: "all",
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
    othersCanAssign: false,
    workspaces: [],
    boardIds: [],
  });

const uid = () => crypto.randomUUID().replaceAll("-", "").slice(0, 12);
const must = <T>(value: T | undefined | null): T => {
  if (value == null) throw new Error("Expected a value");
  return value;
};

let userId: string;
let workspacePublicId: string;
let workspaceId: number;
let memberPublicId: string;
let boardId: number;
let boardPublicId: string;
let listPublicId: string;
let cardPublicId: string;
let events: unknown[];
let subscription: Subscription | undefined;

beforeAll(async () => {
  const suffix = uid();
  const [user] = await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      name: "Editor",
      email: `editor-${suffix}@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  userId = must(user).id;
  workspacePublicId = uid();
  const [workspace] = await db
    .insert(workspaces)
    .values({
      publicId: workspacePublicId,
      name: "Workspace",
      slug: `realtime-${suffix}`,
      createdBy: userId,
      createdAt: new Date(),
    })
    .returning();
  workspaceId = must(workspace).id;
  memberPublicId = uid();
  await db.insert(workspaceMembers).values({
    publicId: memberPublicId,
    email: must(user).email,
    userId,
    workspaceId,
    role: "admin",
    status: "active",
    createdBy: userId,
    createdAt: new Date(),
  });
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const fn of [
    "assertPermission",
    "assertBoardAccess",
    "assertCanEdit",
    "assertCanDelete",
  ] as const)
    vi.spyOn(permissions, fn).mockResolvedValue(undefined);
  vi.spyOn(permissions, "filterBoardAssignable").mockImplementation(((
    _db: unknown,
    _board: unknown,
    members: unknown[],
  ) => Promise.resolve(members)) as never);
  vi.spyOn(notifications, "sendMentionEmails").mockResolvedValue(undefined);
  vi.spyOn(sharedUtils, "uploadObject").mockResolvedValue(undefined);
  vi.spyOn(sharedUtils, "deleteObject").mockResolvedValue(undefined);
  vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "bucket");

  boardPublicId = uid();
  const [createdBoard] = await db
    .insert(boards)
    .values({
      publicId: boardPublicId,
      name: "Board",
      slug: boardPublicId,
      createdBy: userId,
      workspaceId,
    })
    .returning();
  boardId = must(createdBoard).id;
  listPublicId = uid();
  const [createdList] = await db
    .insert(lists)
    .values({
      publicId: listPublicId,
      name: "List",
      index: 0,
      createdBy: userId,
      boardId,
    })
    .returning();
  cardPublicId = uid();
  await db.insert(cards).values({
    publicId: cardPublicId,
    title: "Card",
    index: 0,
    createdBy: userId,
    listId: must(createdList).id,
  });

  subscription?.unsubscribe();
  events = [];
  subscription = openBoardStream(userId, boardId).subscribe(({ data }) => {
    if (data) events.push(data);
  });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  subscription?.unsubscribe();
  await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
});

const actor = () => ({ userId, userName: "Editor" });
const byCard = () => ({ cardPublicId, ...actor() });
const newLabel = () =>
  label.create({ name: "Bug", colourCode: "#fff", boardPublicId, userId });
const newChecklist = () => checklist.create({ name: "Todo", ...byCard() });
const newItem = async () =>
  checklist.createItem({
    checklistPublicId: (await newChecklist()).publicId,
    title: "Item",
    userId,
  });
const newPage = () =>
  tab.createPage({ boardPublicId, name: "Page", content: "One", userId });
const newPageComment = (pagePublicId: string) =>
  tab.addComment({ pagePublicId, comment: "Hi", userId });
const commentOnPage = async () => {
  const pagePublicId = (await newPage()).publicId;
  const { publicId } = await newPageComment(pagePublicId);
  return { pagePublicId, commentPublicId: publicId, userId };
};
const newComment = () => card.addComment({ comment: "Hi", ...byCard() });
const file = {
  filename: "a.txt",
  originalFilename: "a.txt",
  contentType: "text/plain",
  size: 1,
};
const newAttachment = () =>
  attachment.confirm({
    ...file,
    s3Key: `${workspacePublicId}/${cardPublicId}/a.txt`,
    ...byCard(),
  });

const addToPage = (pagePublicId: string) =>
  pageAttachment.upload({
    ...file,
    body: null as never,
    pagePublicId,
    userId,
  });

/** Only an agent can leave one. */
const byAgent = async () => {
  const { id: agentId } = await newAgent();
  const [connection] = await db
    .insert(agentConnections)
    .values({ publicId: uid(), agentId, tool: "other", profile: "helper" })
    .returning({ id: agentConnections.id });
  const agent = {
    userId,
    agentId,
    connectionId: must(connection).id,
    name: null,
    tool: "other" as const,
    otherWorkspaces: "all" as const,
    workspaces: new Map(),
    boardIds: new Set<number>(),
    canDelete: false,
    canManagePeople: false,
    canManageSettings: false,
  };
  return async <T>(run: () => Promise<T>) => {
    setAgentReader(() => agent);
    try {
      return await run();
    } finally {
      setAgentReader(() => undefined);
    }
  };
};

const newNote = async (pagePublicId: string) =>
  (await byAgent())(() =>
    agentNote.saveNote({
      pagePublicId,
      content: "From the price list",
      basedOn: null,
      userId,
    }),
  );

const keepUp = (pagePublicId: string) =>
  upkeep.keep({
    pagePublicId,
    every: "day",
    day: null,
    time: "09:00",
    timeZone: "UTC",
    until: null,
    job: "Look",
    userId,
  });

const askOn = async (pagePublicId: string) => {
  const { members } = must(
    await db.query.workspaces.findFirst({
      columns: {},
      where: eq(workspaces.publicId, workspacePublicId),
      with: { members: { columns: { publicId: true } } },
    }),
  );
  return question.ask({
    kind: "do",
    title: "Sign it",
    people: members.map(({ publicId }) => publicId),
    pagePublicId,
    userId,
  });
};
const newQuestion = async () => askOn((await newPage()).publicId);

// Returns the call to make once the board is set up for it.
const WRITES: Record<
  keyof typeof READS,
  Record<
    string,
    () => Promise<() => Promise<unknown>> | (() => Promise<unknown>)
  >
> = {
  board: {
    update: () => () => board.update({ boardPublicId, name: "New", userId }),
    delete: () => () => board.delete({ boardPublicId, userId }),
    move: async () => {
      const publicId = uid();
      await db.insert(workspaces).values({
        publicId,
        name: "Target",
        slug: `target-${publicId}`,
        createdBy: userId,
        createdAt: new Date(),
      });
      return () =>
        board.move({
          boardPublicId,
          targetWorkspacePublicId: publicId,
          userId,
        });
    },
  },
  tab: {
    createPage: () => newPage,
    updateTab: () => () =>
      tab.updateTab({ boardPublicId, tab: "calendar", index: 0, userId }),
    removeTab: async () => {
      const page = await newPage();
      return () => tab.removeTab({ boardPublicId, tab: page.publicId, userId });
    },
    restoreTab: async () => {
      const on = { boardPublicId, tab: (await newPage()).publicId, userId };
      await tab.removeTab(on);
      return () => tab.restoreTab(on);
    },
    deleteRemovedPage: async () => {
      const pagePublicId = (await newPage()).publicId;
      await tab.removeTab({ boardPublicId, tab: pagePublicId, userId });
      return () =>
        tab.deleteRemovedPage({ boardPublicId, pagePublicId, userId });
    },
    addComment: async () => {
      const page = await newPage();
      return () => newPageComment(page.publicId);
    },
    updateComment: async () => {
      const on = await commentOnPage();
      return () => tab.updateComment({ ...on, comment: "Bye" });
    },
    deleteComment: async () => {
      const on = await commentOnPage();
      return () => tab.deleteComment(on);
    },
    changeWidget: async () => {
      const page = await newPage();
      await tab.savePage({
        pagePublicId: page.publicId,
        content: widgetBlock({ type: "callout", name: "top", text: "Hi" }),
        basedOn: page.version?.publicId ?? null,
        userId,
      });
      return () =>
        tab.changeWidget({
          pagePublicId: page.publicId,
          name: "top",
          change: { text: "Bye" },
          userId,
        });
    },
    savePage: async () => {
      const page = await newPage();
      return () =>
        tab.savePage({
          pagePublicId: page.publicId,
          content: "Two",
          basedOn: page.version?.publicId ?? null,
          userId,
        });
    },
    restorePageVersion: async () => {
      const page = await newPage();
      return () =>
        tab.restorePageVersion({
          pagePublicId: page.publicId,
          versionPublicId: must(page.version).publicId,
          userId,
        });
    },
  },
  pages: {
    movePage: async () => {
      const { publicId: pagePublicId } = await newPage();
      return () => pages.movePage({ pagePublicId, parentPage: null, userId });
    },
  },
  list: {
    create: () => () => list.create({ name: "Next", boardPublicId, userId }),
    update: () => () => list.update({ listPublicId, name: "New", userId }),
    delete: () => () => list.delete({ listPublicId, userId }),
  },
  card: {
    create: () => () =>
      card.create({
        title: "Card",
        description: "",
        listPublicId,
        labelPublicIds: [],
        memberPublicIds: [],
        position: "end",
        ...actor(),
      }),
    update: () => () => card.update({ title: "New", ...byCard() }),
    delete: () => () => card.delete(byCard()),
    archive: () => () => card.archive(byCard()),
    unarchive: async () => {
      await card.archive(byCard());
      return () => card.unarchive(byCard());
    },
    duplicate: () => () =>
      card.duplicate({
        listPublicId,
        copyLabels: false,
        copyMembers: false,
        copyChecklists: false,
        ...byCard(),
      }),
    addComment: () => newComment,
    updateComment: async () => {
      const { publicId } = await newComment();
      return () =>
        card.updateComment({
          commentPublicId: publicId,
          comment: "Edited",
          ...byCard(),
        });
    },
    deleteComment: async () => {
      const { publicId } = await newComment();
      return () =>
        card.deleteComment({ commentPublicId: publicId, ...byCard() });
    },
    addLabel: async () => {
      const { publicId } = await newLabel();
      return () => card.addLabel({ labelPublicId: publicId, ...byCard() });
    },
    removeLabel: async () => {
      const { publicId } = await newLabel();
      await card.addLabel({ labelPublicId: publicId, ...byCard() });
      return () => card.removeLabel({ labelPublicId: publicId, ...byCard() });
    },
    addMember: () => () =>
      card.addMember({ workspaceMemberPublicId: memberPublicId, ...byCard() }),
    removeMember: async () => {
      await card.addMember({
        workspaceMemberPublicId: memberPublicId,
        ...byCard(),
      });
      return () =>
        card.removeMember({
          workspaceMemberPublicId: memberPublicId,
          ...byCard(),
        });
    },
    addAgent: async () => {
      const { publicId } = await newAgent();
      return () => card.addAgent({ agentPublicId: publicId, ...byCard() });
    },
    removeAgent: async () => {
      const { publicId } = await newAgent();
      await card.addAgent({ agentPublicId: publicId, ...byCard() });
      return () => card.removeAgent({ agentPublicId: publicId, ...byCard() });
    },
  },
  label: {
    create: () => newLabel,
    update: async () => {
      const { publicId } = await newLabel();
      return () =>
        label.update({
          labelPublicId: publicId,
          name: "New",
          colourCode: "#000",
          userId,
        });
    },
    delete: async () => {
      const { publicId } = await newLabel();
      return () => label.delete({ labelPublicId: publicId, userId });
    },
  },
  checklist: {
    create: () => newChecklist,
    update: async () => {
      const { publicId } = await newChecklist();
      return () =>
        checklist.update({ checklistPublicId: publicId, name: "New", userId });
    },
    delete: async () => {
      const { publicId } = await newChecklist();
      return () => checklist.delete({ checklistPublicId: publicId, userId });
    },
    createItem: async () => {
      const { publicId } = await newChecklist();
      return () =>
        checklist.createItem({
          checklistPublicId: publicId,
          title: "Item",
          userId,
        });
    },
    updateItem: async () => {
      const { publicId } = await newItem();
      return () =>
        checklist.updateItem({
          checklistItemPublicId: publicId,
          completed: true,
          userId,
        });
    },
    deleteItem: async () => {
      const { publicId } = await newItem();
      return () =>
        checklist.deleteItem({ checklistItemPublicId: publicId, userId });
    },
  },
  attachment: {
    upload: () => () =>
      attachment.upload({ ...file, body: null as never, ...byCard() }),
    confirm: () => newAttachment,
    delete: async () => {
      const { publicId } = await newAttachment();
      return () => attachment.delete({ attachmentPublicId: publicId, userId });
    },
  },
  pageAttachment: {
    upload: async () => {
      const { publicId } = await newPage();
      return () => addToPage(publicId);
    },
    uploadForAnswer: async () => {
      const { publicId } = await newQuestion();
      return () =>
        pageAttachment.uploadForAnswer({
          ...file,
          body: null as never,
          questionPublicId: publicId,
          userId,
        });
    },
    delete: async () => {
      const { publicId } = await addToPage((await newPage()).publicId);
      return () =>
        pageAttachment.delete({ attachmentPublicId: publicId, userId });
    },
  },
  agentNote: {
    saveNote: async () => {
      const { publicId } = await newPage();
      return () => newNote(publicId);
    },
    delete: async () => {
      const pagePublicId = (await newPage()).publicId;
      const { publicId } = await newNote(pagePublicId);
      return () =>
        agentNote.delete({ pagePublicId, notePublicId: publicId, userId });
    },
  },
  upkeep: {
    keep: async () => {
      const { publicId } = await newPage();
      const act = await byAgent();
      return () => act(() => keepUp(publicId));
    },
    markDone: async () => {
      const pagePublicId = (await newPage()).publicId;
      const act = await byAgent();
      await act(() => keepUp(pagePublicId));
      return () => act(() => upkeep.markDone({ pagePublicId, userId }));
    },
    stop: async () => {
      const pagePublicId = (await newPage()).publicId;
      const act = await byAgent();
      await act(() => keepUp(pagePublicId));
      return () => upkeep.stop({ pagePublicId, userId });
    },
  },
  question: {
    ask: async () => {
      const page = await newPage();
      return () => askOn(page.publicId);
    },
    revise: async () => {
      const { publicId } = await newQuestion();
      return () =>
        question.revise({ questionPublicId: publicId, title: "New", userId });
    },
    respond: async () => {
      const { publicId, revision } = await newQuestion();
      return () =>
        question.respond({
          questionPublicId: publicId,
          revision,
          response: { type: "answer" },
          userId,
        });
    },
    addNote: async () => {
      const { publicId } = await newQuestion();
      return () =>
        question.addNote({
          questionPublicId: publicId,
          type: "comment",
          text: "Hi",
          userId,
        });
    },
  },
};

const services = {
  board,
  tab,
  list,
  card,
  label,
  checklist,
  attachment,
  pageAttachment,
  agentNote,
  upkeep,
  question,
  pages,
};
const serviceNames = Object.keys(services) as (keyof typeof services)[];

it.each(serviceNames)("every %s method is listed here", (name) => {
  const methods = Object.getOwnPropertyNames(
    Object.getPrototypeOf(services[name]),
  ).filter((method) => !PRIVATE.includes(method));

  expect(methods.sort()).toEqual(
    [...READS[name], ...Object.keys(WRITES[name])].sort(),
  );
});

describe.each(serviceNames)("%s", (name) => {
  it.each(Object.keys(WRITES[name]))("%s publishes once", async (method) => {
    const run = await must(WRITES[name][method])();
    events.length = 0;

    await run();

    expect(events).toHaveLength(1);
    if (["checklist", "attachment"].includes(name))
      expect(events).toEqual([{ cardPublicId }]);
  });
});

it("publishes nothing when the change fails", async () => {
  vi.mocked(permissions.assertCanEdit).mockRejectedValue(new Error("No"));
  vi.spyOn(cardAttachmentRepo, "create").mockResolvedValue(undefined);

  await expect(card.update({ title: "New", ...byCard() })).rejects.toThrow();
  await expect(newAttachment()).rejects.toThrow();

  expect(events).toEqual([]);
});

it("tells both boards when a card moves between them", async () => {
  const otherPublicId = uid();
  const [other] = await db
    .insert(boards)
    .values({
      publicId: otherPublicId,
      name: "Other",
      slug: otherPublicId,
      createdBy: userId,
      workspaceId,
    })
    .returning();
  const target = await list.create({
    name: "Target",
    boardPublicId: otherPublicId,
    userId,
  });
  const otherEvents: unknown[] = [];
  const otherSubscription = openBoardStream(userId, must(other).id).subscribe(
    ({ data }) => data && otherEvents.push(data),
  );

  await card.update({ listPublicId: must(target).publicId, ...byCard() });
  otherSubscription.unsubscribe();

  expect(events).toEqual([{ cardPublicId }]);
  expect(otherEvents).toEqual([{ cardPublicId }]);
});

it("closes the streams of a board that moves to another workspace", async () => {
  const move = await must(WRITES.board.move)();

  await move();

  expect(subscription?.closed).toBe(true);
});

it("doesn't publish a favourite, which only its owner sees", async () => {
  await board.update({ boardPublicId, favorite: true, userId });

  expect(events).toEqual([]);
});

it("treats a deleted card's checklists as gone", async () => {
  const { publicId } = await checklist.create({
    cardPublicId,
    name: "Steps",
    userId,
  });
  await card.delete({ cardPublicId, userId, userName: "Editor" });

  await expect(
    checklist.get({ checklistPublicId: publicId, userId }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    checklist.update({ checklistPublicId: publicId, name: "Renamed", userId }),
  ).rejects.toMatchObject({ status: 404 });
});
