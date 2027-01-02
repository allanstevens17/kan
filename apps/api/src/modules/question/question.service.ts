import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";

import type { StoredQuestion } from "@kan/db/repository/question.repo";
import type { AgentTool } from "@kan/db/schema";
import type { QuestionAnswer } from "@kan/shared/questions";
import { agentBoardIds, currentAgent } from "@kan/db/agent-context";
import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as boardTabRepo from "@kan/db/repository/boardTab.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as pageAttachmentRepo from "@kan/db/repository/pageAttachment.repo";
import * as questionRepo from "@kan/db/repository/question.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createAvatarUrlResolver } from "@kan/server/utils/avatarUrls";
import {
  assertPermission,
  hasBoardAccess,
  hasPermission,
  isWorkspaceAdmin,
} from "@kan/server/utils/permissions";
import {
  canSendBackFor,
  MAX_SEND_BACKS,
  questionIdsIn,
  withQuestion,
} from "@kan/shared/questions";
import { generateCoverUrl } from "@kan/shared/utils";

import type {
  AskQuestionDto,
  QuestionNoteDto,
  RespondToQuestionDto,
  ReviseQuestionDto,
} from "./dto/question.dto.js";
import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { BoardTabService } from "../board-tab/board-tab.service.js";
import { MAX_PAGE_LENGTH } from "../board-tab/dto/board-tab.dto.js";
import { FILE_ID } from "./dto/question.dto.js";

// So that an agent sorts out what matters before it asks for more attention.
const MAX_OPEN_PER_AGENT = 15;
const DECISIONS_SHOWN = 30;
const PLACE_TRIES = 3;

type Response = RespondToQuestionDto["response"];
type Answer = Extract<Response, { type: "answer" }>;
type Page = Awaited<ReturnType<BoardTabService["page"]>>;
type Event = StoredQuestion["events"][number];

interface Wording {
  kind: StoredQuestion["kind"];
  title: string;
  reason: string;
  next: string;
  waiting: string;
  content: string;
  options: StoredQuestion["options"];
  isMultiple: boolean;
  input: StoredQuestion["input"];
  dueDate: string | null;
}

const WORDING = [
  "kind",
  "title",
  "reason",
  "next",
  "waiting",
  "content",
  "options",
  "isMultiple",
  "input",
  "dueDate",
] as const satisfies (keyof Wording)[];

const wordingOf = (
  input: AskQuestionDto | ReviseQuestionDto,
  before?: StoredQuestion,
): Wording => {
  const given = Object.fromEntries(
    WORDING.filter((key) => input[key] !== undefined).map((key) => [
      key,
      input[key],
    ]),
  );
  const wording: Wording = {
    kind: "write",
    title: "",
    reason: "",
    next: "",
    waiting: "",
    content: "",
    options: [],
    isMultiple: false,
    input: "text",
    dueDate: null,
    ...(before && Object.fromEntries(WORDING.map((key) => [key, before[key]]))),
    ...given,
  };
  // What belongs to another kind would only confuse.
  return {
    ...wording,
    content: wording.kind === "approve" ? wording.content : "",
    options: wording.kind === "choose" ? wording.options : [],
    isMultiple: wording.kind === "choose" && wording.isMultiple,
    input: wording.kind === "write" ? wording.input : "text",
  };
};

/** Refuses a question that nobody could answer well. */
function assertComplete(question: Wording) {
  const { kind, options, content, reason, next } = question;
  const missing: string[] = [];
  if (kind === "choose") {
    if (options.length < 2) missing.push("at least two options");
    if (new Set(options.map(({ label }) => label)).size < options.length)
      throw new BadRequestException("Two options say the same thing");
  }
  if (kind === "approve" && !content)
    missing.push("content: exactly what is approved, word for word");
  if (currentAgent()) {
    if (!reason) missing.push("reason: why you ask and what you suggest");
    if (!next) missing.push("next: what happens once it is answered");
    if (kind === "choose" && !options.some(({ isSuggested }) => isSuggested))
      missing.push("isSuggested on the option you would choose");
  }
  if (missing.length)
    throw new BadRequestException(
      `This question isn't ready to ask. It still needs ${missing.join("; ")}.`,
    );
}

const sendBacks = (question: StoredQuestion) =>
  question.events.filter(
    ({ type, data }) =>
      type === "sent_back" &&
      (data.reason === "more_info" || data.reason === "wrong_question"),
  ).length;

const mustBeOpen = (question: StoredQuestion) =>
  sendBacks(question) >= MAX_SEND_BACKS;

const last = (question: StoredQuestion, types: Event["type"][]) =>
  question.events.filter(({ type }) => types.includes(type)).at(-1);

/** The answer that counts: the newest, and only for the question as it is. */
const currentAnswer = (question: StoredQuestion) =>
  question.status === "answered"
    ? last(question, ["answered", "decided"])
    : undefined;

const asAsked = ({ title, content, options }: StoredQuestion) => ({
  title,
  content,
  options: options.map(({ label }) => label),
});

/** An agent answers for what it asked itself, a person for their agents too. */
const isAsker = (question: StoredQuestion, userId: string) => {
  const agent = currentAgent();
  return agent
    ? question.agentConnection?.agent.id === agent.agentId
    : question.createdBy === userId;
};

type Attachments = NonNullable<QuestionAnswer["attachments"]>;

function toAnswer(
  question: StoredQuestion,
  response: Answer,
  attachments: Attachments,
): { answer: QuestionAnswer; text: string } {
  const { answer, text } = withoutFiles(
    question,
    response,
    attachments.length > 0,
  );
  return {
    answer: attachments.length ? { ...answer, attachments } : answer,
    text,
  };
}

function withoutFiles(
  question: StoredQuestion,
  response: Answer,
  /** Which will do as an answer in someone's own words. */
  hasFiles: boolean,
): { answer: QuestionAnswer; text: string } {
  const text = response.text ?? "";
  const { kind, options, isMultiple, input } = question;
  switch (kind) {
    case "choose": {
      const places = [...new Set(response.choices ?? [])].sort((a, b) => a - b);
      const choices = places.map((place) => {
        const option = options[place];
        if (!option) throw new BadRequestException("There is no such option");
        return option.label;
      });
      if (choices.length > 1 && !isMultiple)
        throw new BadRequestException("Only one option can be chosen");
      if (!choices.length && !text && !hasFiles)
        throw new BadRequestException("Choose an option or write an answer");
      return { answer: { choices }, text };
    }
    case "approve": {
      const { outcome } = response;
      if (!outcome)
        throw new BadRequestException("Say whether it is approved or not");
      if (outcome === "changes" && !text)
        throw new BadRequestException("Say what has to change");
      return { answer: { outcome }, text };
    }
    case "write": {
      if (input === "text") {
        if (!text && !hasFiles)
          throw new BadRequestException("Write an answer");
        return { answer: {}, text };
      }
      const value = response.value ?? "";
      // Their own words will do, such as "not before spring".
      if (!value && (text || hasFiles)) return { answer: {}, text };
      const isValid =
        input === "date"
          ? z.iso.date().safeParse(value).success
          : value !== "" && Number.isFinite(Number(value));
      if (!isValid)
        throw new BadRequestException(
          input === "date" ? "That isn't a date" : "That isn't a number",
        );
      return { answer: { value }, text };
    }
    case "do":
      return { answer: { outcome: "done" }, text };
  }
}

/**
 * Fork addition. Anyone who can write on a page can ask a question there, and
 * so can their agents. Only the people it is for can answer, in person.
 */
@Injectable()
export class QuestionService {
  constructor(private readonly boardTabService: BoardTabService) {}

  private async find(
    publicId: string,
    userId: string,
    permission: Parameters<BoardTabService["page"]>[2],
  ) {
    const question = await assertFound(
      questionRepo.getByPublicId(db, publicId),
      `Question with public ID ${publicId} not found`,
    );
    const page = await this.boardTabService.page(
      question.tab.publicId,
      userId,
      permission,
    );
    return { question, page };
  }

  private actor() {
    const resolveAvatarUrl = createAvatarUrlResolver();
    const image = async (key: string | null) =>
      key && (await resolveAvatarUrl(key));
    return async (
      author: { name: string | null; image: string | null } | null,
      connection: {
        tool: AgentTool;
        agent: { name: string | null; image: string | null };
      } | null,
    ) =>
      author && {
        name: author.name,
        image: await image(author.image),
        agent: connection && {
          name: connection.agent.name,
          tool: connection.tool,
          image: await image(connection.agent.image),
        },
      };
  }

  /** Whether they may read comments there, asked once per workspace. */
  private commentReader(userId: string) {
    const known = new Map<number, Promise<boolean>>();
    return (workspaceId: number) => {
      const answer =
        known.get(workspaceId) ??
        hasPermission(db, userId, workspaceId, "comment:view");
      known.set(workspaceId, answer);
      return answer;
    };
  }

  /** Where to load an option's picture, if it is still there. */
  private async imageUrl(
    { image }: StoredQuestion["options"][number],
    pagePublicId: string,
  ) {
    if (!image || !FILE_ID.test(image)) return image ?? null;
    const file = await pageAttachmentRepo.getByPublicId(db, image);
    return file?.tab.publicId === pagePublicId
      ? generateCoverUrl(file.s3Key)
      : null;
  }

  private async assertPicturesAreThere(
    page: Page,
    options: StoredQuestion["options"],
  ) {
    const files = options.flatMap(({ image }) =>
      image && FILE_ID.test(image) ? [image] : [],
    );
    if (!files.length) return;
    const there = await pageAttachmentRepo.getOnPage(db, {
      tabId: page.id,
      publicIds: files,
    });
    const missing = files.filter(
      (file) => !there.some(({ publicId }) => publicId === file),
    );
    if (missing.length)
      throw new BadRequestException(
        `There is no file ${missing.join(", ")} on this page. Upload the picture to the page first and use the ID you get.`,
      );
  }

  private async present(
    question: StoredQuestion,
    userId: string,
    actor = this.actor(),
    mayReadComments = this.commentReader(userId),
  ) {
    const showsComments = await mayReadComments(question.tab.board.workspaceId);
    const answer = currentAnswer(question);
    const sentBack =
      question.status === "back" ? last(question, ["sent_back"]) : undefined;
    const you = question.people.find((person) => person.userId === userId);
    return {
      publicId: question.publicId,
      page: {
        publicId: question.tab.publicId,
        name: question.tab.name ?? "",
        board: {
          publicId: question.tab.board.publicId,
          name: question.tab.board.name,
          isPagesArea: question.tab.board.isPagesArea,
        },
      },
      kind: question.kind,
      title: question.title,
      reason: question.reason,
      next: question.next,
      waiting: question.waiting,
      content: question.content,
      options: await Promise.all(
        question.options.map(async (option) => ({
          ...option,
          imageUrl: await this.imageUrl(option, question.tab.publicId),
        })),
      ),
      isMultiple: question.isMultiple,
      input: question.input,
      dueDate: question.dueDate,
      revision: question.revision,
      status: question.status,
      hasNews: question.hasNews,
      askedBy: await actor(question.author, question.agentConnection),
      askedAt: question.createdAt.toISOString(),
      isMine: isAsker(question, userId),
      people: await Promise.all(
        question.people.map(async (person) => ({
          name: person.user.name,
          image: (await actor(person.user, null))?.image ?? null,
          isYou: person.userId === userId,
        })),
      ),
      laterUntil: you?.laterUntil ?? null,
      answer: answer
        ? {
            choices: answer.data.answer?.choices ?? [],
            value: answer.data.answer?.value ?? null,
            outcome: answer.data.answer?.outcome ?? null,
            attachments: answer.data.answer?.attachments ?? [],
            text: answer.text,
            by: await actor(answer.author, answer.agentConnection),
            at: answer.createdAt.toISOString(),
          }
        : null,
      sentBack: sentBack?.data.reason
        ? {
            reason: sentBack.data.reason,
            text: sentBack.text,
            by: await actor(sentBack.author, sentBack.agentConnection),
            at: sentBack.createdAt.toISOString(),
          }
        : null,
      mustBeOpen: mustBeOpen(question),
      events: await Promise.all(
        question.events
          .filter(({ type }) => showsComments || type !== "comment")
          .map(async (event) => ({
            publicId: event.publicId,
            type: event.type,
            revision: event.revision,
            text: event.text,
            by: await actor(event.author, event.agentConnection),
            at: event.createdAt.toISOString(),
            reason: event.data.reason ?? null,
            choices: event.data.answer?.choices ?? [],
            value: event.data.answer?.value ?? null,
            outcome: event.data.answer?.outcome ?? null,
            attachments: event.data.answer?.attachments ?? [],
            passedTo: event.data.passedTo ?? [],
            asked: event.data.asked ?? null,
          })),
      ),
    };
  }

  private async presentAll(questions: StoredQuestion[], userId: string) {
    const actor = this.actor();
    const mayReadComments = this.commentReader(userId);
    return Promise.all(
      questions.map((question) =>
        this.present(question, userId, actor, mayReadComments),
      ),
    );
  }

  /** Changes it, and shows it as it is then. */
  private async change(
    input: { questionPublicId: string; userId: string },
    page: Page,
    decide: Parameters<typeof questionRepo.change>[2],
  ) {
    const isChanged = await questionRepo.change(
      db,
      input.questionPublicId,
      decide,
    );
    if (!isChanged) throw new NotFoundException("Question not found");
    publishBoardChange(page.board.id, undefined, page.publicId);
    return this.get(input);
  }

  /** The users behind these members, if they can open the page. */
  private async people(page: Page, memberPublicIds: string[]) {
    const ids = [...new Set(memberPublicIds)];
    const members = await memberRepo.getByPublicIdsWithUsers(
      db,
      ids,
      page.board.workspaceId,
    );
    return Promise.all(
      ids.map(async (publicId) => {
        const user = members.find(
          (member) => member.publicId === publicId,
        )?.user;
        if (!user)
          throw new NotFoundException(
            `Member with public ID ${publicId} not found, or not in this workspace yet`,
          );
        if (
          !(await hasPermission(
            db,
            user.id,
            page.board.workspaceId,
            "board:view",
          )) ||
          !(await hasBoardAccess(db, user.id, page.board))
        )
          throw new BadRequestException(
            `${user.name ?? "This person"} can't open this board, so they would never see the question`,
          );
        return { id: user.id, name: user.name };
      }),
    );
  }

  private async assertRoomFor(userIds: string[], besides?: StoredQuestion) {
    const agent = currentAgent();
    if (!agent) return;
    for (const userId of userIds)
      if (
        (await questionRepo.countOpen(db, {
          agentId: agent.agentId,
          userId,
          besidesId: besides?.id,
        })) >= MAX_OPEN_PER_AGENT
      )
        throw new BadRequestException(
          `You already have ${MAX_OPEN_PER_AGENT} questions open with one of these people. Withdraw what no longer matters, or wait for answers.`,
        );
  }

  async get(input: { questionPublicId: string; userId: string }) {
    const { question } = await this.find(
      input.questionPublicId,
      input.userId,
      "board:view",
    );
    return this.present(question, input.userId);
  }

  async getForPage(input: { pagePublicId: string; userId: string }) {
    const page = await this.boardTabService.page(
      input.pagePublicId,
      input.userId,
      "board:view",
    );
    const onPage = questionIdsIn(page.version?.content ?? "");
    const questions = await this.presentAll(
      await questionRepo.getByTabId(db, page.id),
      input.userId,
    );
    return {
      results: questions.map((question) => ({
        ...question,
        isOnPage: onPage.includes(question.publicId),
      })),
    };
  }

  async getAsked(userId: string) {
    const agent = currentAgent();
    const asked = await questionRepo.getAskedBy(
      db,
      agent ? { agentId: agent.agentId } : { userId },
    );
    const boards = new Map(asked.map(({ tab }) => [tab.board.id, tab.board]));
    const open = new Set<number>();
    await Promise.all(
      [...boards.values()].map(async (board) => {
        if (
          (await hasPermission(db, userId, board.workspaceId, "board:view")) &&
          (await hasBoardAccess(db, userId, board))
        )
          open.add(board.id);
      }),
    );
    return {
      results: await this.presentAll(
        asked.filter(({ tab }) => open.has(tab.board.id)),
        userId,
      ),
    };
  }

  async getDecisions(input: {
    workspacePublicId: string;
    q?: string;
    userId: string;
  }) {
    const { userId } = input;
    const workspace = await assertFound(
      workspaceRepo
        .getByPublicId(db, input.workspacePublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      "Workspace not found",
    );
    await assertPermission(db, userId, workspace.id, "board:view");
    const decisions = await questionRepo.getDecisions(db, {
      workspaceId: workspace.id,
      text: input.q,
      limit: DECISIONS_SHOWN,
      memberBoardIds: (await isWorkspaceAdmin(db, userId, workspace.id))
        ? undefined
        : await boardMemberRepo.getMemberBoardIds(db, {
            workspaceId: workspace.id,
            userId,
          }),
      agentBoardIds: agentBoardIds(userId, workspace.id),
    });
    return { results: await this.presentAll(decisions, userId) };
  }

  async ask(input: AskQuestionDto & { pagePublicId: string; userId: string }) {
    const { userId, after, isPlaced } = input;
    const page = await this.boardTabService.page(
      input.pagePublicId,
      userId,
      "card:edit",
    );
    const wording = wordingOf(input);
    assertComplete(wording);
    await this.assertPicturesAreThere(page, wording.options);
    if (!input.people && !currentAgent())
      throw new BadRequestException("Say who the question is for");
    const userIds = input.people
      ? (await this.people(page, input.people)).map(({ id }) => id)
      : [userId];
    await this.assertRoomFor(userIds);
    // Before it exists, so a wrong place leaves nothing behind.
    if (
      !isPlaced &&
      withQuestion(page.version?.content ?? "", "", after) === null
    )
      throw new BadRequestException(
        `The page doesn't have "${after}" on it. Use words from one line of the page, or leave it out to ask at the end.`,
      );

    const questionPublicId = await questionRepo.create(db, {
      question: { ...wording, tabId: page.id, createdBy: userId },
      userIds,
    });
    if (!isPlaced && !(await this.place(input, questionPublicId))) {
      await questionRepo.discard(db, questionPublicId);
      throw new ConflictException({
        code: "page_changed",
        message:
          "The question couldn't be put on the page, because it is being changed or is full. Nothing was asked. Try again.",
      });
    }
    publishBoardChange(page.board.id, undefined, page.publicId);
    return this.get({ questionPublicId, userId });
  }

  private async place(
    input: { pagePublicId: string; after?: string; userId: string },
    questionPublicId: string,
  ) {
    for (let tries = 0; tries < PLACE_TRIES; tries++) {
      const page = await this.boardTabService.page(
        input.pagePublicId,
        input.userId,
        "card:edit",
      );
      const content = withQuestion(
        page.version?.content ?? "",
        questionPublicId,
        input.after,
      );
      if (content === null || content.length > MAX_PAGE_LENGTH) return false;
      if (
        await boardTabRepo.saveVersion(db, {
          tabId: page.id,
          content,
          basedOn: page.version?.publicId ?? null,
          createdBy: input.userId,
        })
      )
        return true;
    }
    return false;
  }

  async revise(
    input: ReviseQuestionDto & { questionPublicId: string; userId: string },
  ) {
    const { page, question: before } = await this.find(
      input.questionPublicId,
      input.userId,
      "card:edit",
    );
    const userIds =
      input.people &&
      (await this.people(page, input.people)).map(({ id }) => id);
    // Whoever has it open already has room for it.
    const asked = before.people.map(({ userId }) => userId);
    if (input.options) await this.assertPicturesAreThere(page, input.options);
    await this.assertRoomFor(
      (userIds ?? asked).filter(
        (id) => before.status !== "open" || !asked.includes(id),
      ),
      before,
    );

    return this.change(input, page, (question) => {
      if (!isAsker(question, input.userId))
        throw new ForbiddenException("Only whoever asked can change it");
      if (question.status === "withdrawn")
        throw new ConflictException("This question was withdrawn");
      const wording = wordingOf(input, question);
      assertComplete(wording);
      if (
        mustBeOpen(question) &&
        (wording.kind === "choose" || wording.kind === "approve")
      )
        throw new BadRequestException(
          `This was sent back ${sendBacks(question)} times. Ask it as 'write' now, in plain words: what should you understand before you go on?`,
        );
      const isSame = WORDING.every(
        (key) => JSON.stringify(wording[key]) === JSON.stringify(question[key]),
      );
      if (isSame && !userIds)
        throw new BadRequestException("Nothing about it changed");
      return {
        fields: {
          ...wording,
          revision: question.revision + 1,
          status: "open",
          hasNews: false,
        },
        userIds,
        clearLater: true,
        event: {
          type: "revised",
          data: { asked: asAsked(question) },
          createdBy: input.userId,
        },
      };
    });
  }

  /** What goes with their answer, which is on the page already. */
  private async attachments(page: Page, publicIds: string[]) {
    const ids = [...new Set(publicIds)];
    if (!ids.length) return [];
    const found = await pageAttachmentRepo.getOnPage(db, {
      tabId: page.id,
      publicIds: ids,
    });
    if (found.length < ids.length)
      throw new BadRequestException(
        "One of these files isn't on the page any more. Nothing was saved. Add it again.",
      );
    return found;
  }

  async respond(
    input: RespondToQuestionDto & { questionPublicId: string; userId: string },
  ) {
    const { response, userId } = input;
    const { page } = await this.find(
      input.questionPublicId,
      userId,
      "board:view",
    );
    const passTo =
      response.type === "pass_on"
        ? await this.people(page, response.people)
        : [];
    const attachments =
      response.type === "answer"
        ? await this.attachments(page, response.attachments ?? [])
        : [];

    return this.change(input, page, (question) => {
      if (!question.people.some((person) => person.userId === userId))
        throw new ForbiddenException("This question isn't for you");
      if (question.status === "withdrawn")
        throw new ConflictException("This question was withdrawn");
      if (question.revision !== input.revision)
        throw new ConflictException({
          code: "question_changed",
          message:
            "This question changed since you read it. Nothing was saved. Read it again first.",
        });
      const settled = currentAnswer(question);
      // What an agent decided, anyone it was for can still overrule.
      const isSettledByOther =
        settled?.type === "answered" && settled.createdBy !== userId;
      if (isSettledByOther)
        throw new ConflictException({
          code: "already_answered",
          message: `${settled.author?.name ?? "Someone else"} already answered this.`,
        });
      const hasNews = !!question.agentConnectionId;

      if (response.type === "answer") {
        const { answer, text } = toAnswer(question, response, attachments);
        return {
          fields: { status: "answered", hasNews },
          clearLater: true,
          event: {
            type: "answered",
            text,
            data: { answer, asked: asAsked(question) },
            createdBy: userId,
          },
        };
      }

      if (question.status !== "open")
        throw new ConflictException({
          code: "question_changed",
          message:
            "This question isn't open any more. Nothing was saved. Read it again first.",
        });
      switch (response.type) {
        case "send_back": {
          const { reason } = response;
          if (!canSendBackFor(question.kind, reason))
            throw new BadRequestException(
              "This kind of question can't be sent back for that",
            );
          if (reason === "stuck" && !response.text)
            throw new BadRequestException("Say what you are stuck on");
          return {
            fields: { status: "back", hasNews },
            clearLater: true,
            event: {
              type: "sent_back",
              text: response.text ?? "",
              data: { reason },
              createdBy: userId,
            },
          };
        }
        case "pass_on": {
          const to = passTo.filter(({ id }) => id !== userId);
          if (!to.length)
            throw new BadRequestException("Pass it to somebody else");
          return {
            fields: {},
            passOn: { from: userId, to: to.map(({ id }) => id) },
            event: {
              type: "passed_on",
              text: response.text ?? "",
              data: { passedTo: to.map(({ name }) => name ?? "") },
              createdBy: userId,
            },
          };
        }
        case "later":
          return { later: { userId, until: response.until } };
      }
    });
  }

  async addNote(
    input: QuestionNoteDto & { questionPublicId: string; userId: string },
  ) {
    const { type, userId } = input;
    const text = input.text ?? "";
    const { page } = await this.find(
      input.questionPublicId,
      userId,
      type === "comment" ? "comment:create" : "board:view",
    );
    if (type !== "withdrawn" && !text)
      throw new BadRequestException("There is no text");
    // Whoever can take the question off the page can also call it off.
    const mayWithdraw =
      type === "withdrawn" &&
      !currentAgent() &&
      (await hasPermission(db, userId, page.board.workspaceId, "card:edit"));

    return this.change(input, page, (question) => {
      const isOwn = isAsker(question, userId);
      const byItself = isOwn && !!currentAgent();
      const event = { type, text, createdBy: userId };
      // For the agent that asked, unless it is the one saying it.
      const hasNews = !!question.agentConnectionId && !byItself;
      if (type === "comment")
        return { fields: hasNews ? { hasNews } : {}, event };
      if (!isOwn && !mayWithdraw)
        throw new ForbiddenException("Only whoever asked can do this");
      if (question.status === "withdrawn")
        throw new ConflictException("This question was withdrawn");

      switch (type) {
        case "understood":
          if (question.status !== "answered")
            throw new ConflictException("This question isn't answered yet");
          return { fields: { hasNews: false }, event };
        case "decided":
          if (
            question.status !== "back" ||
            last(question, ["sent_back"])?.data.reason !== "you_decide"
          )
            throw new ForbiddenException(
              "Nobody told you to decide this yourself",
            );
          return {
            fields: { status: "answered", hasNews: false },
            event: { ...event, data: { asked: asAsked(question) } },
          };
        case "withdrawn":
          return { fields: { status: "withdrawn", hasNews }, event };
      }
    });
  }
}
