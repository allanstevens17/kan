import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { agentBoardIds } from "@kan/db/agent-context";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as forYouRepo from "@kan/db/repository/forYou.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createAvatarUrlResolver } from "@kan/server/utils/avatarUrls";
import {
  assertBoardAccess,
  assertPermission,
  hasBoardAccess,
  hasPermission,
  isWorkspaceAdmin,
} from "@kan/server/utils/permissions";

import { assertFound } from "../../common/assert-found.util.js";
import { db } from "../../common/session.util.js";
import { whoseArea } from "./area.util.js";

type Task = Awaited<ReturnType<typeof forYouRepo.getTasks>>[number];
type WaitingPage = Awaited<
  ReturnType<typeof forYouRepo.getWaitingPages>
>[number];
type Board = Task["board"];

/** The day it is somewhere, as yyyy-MM-dd. */
const dayIn = (timeZone: string) => {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (date: Date) => format.format(date);
};

const byDueDate = (a: Task, b: Task) =>
  (a.dueDate?.getTime() ?? Infinity) === (b.dueDate?.getTime() ?? Infinity)
    ? a.createdAt.getTime() - b.createdAt.getTime()
    : (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity);

/** The same person or agent only once. */
const askers = (page: WaitingPage) => [
  ...new Map(
    page.questions.flatMap(({ author, agentConnection: by }) =>
      author
        ? [[`${author.name}/${by?.agent.name}/${by?.tool}`, { author, by }]]
        : [],
    ),
  ).values(),
];

/**
 * Fork addition. Everyone has a place of their own in each workspace: pages,
 * and My tasks, which Kan fills itself. Workspace admins can open those of
 * others, always as themselves.
 */
@Injectable()
export class ForYouService {
  private async workspace(workspacePublicId: string, userId: string) {
    const workspace = await assertFound(
      workspaceRepo
        .getByPublicId(db, workspacePublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      "Workspace not found",
    );
    await assertPermission(db, userId, workspace.id, "board:view");
    return workspace;
  }

  /** The boards, out of these, that all of these people can open. */
  private async openTo(userIds: string[], boards: Board[]) {
    const all = new Map(boards.map((board) => [board.id, board]));
    const open = new Set<number>();
    await Promise.all(
      [...all.values()].map(async (board) => {
        for (const userId of userIds)
          if (
            !(await hasPermission(
              db,
              userId,
              board.workspaceId,
              "board:view",
            )) ||
            !(await hasBoardAccess(db, userId, board))
          )
            return;
        open.add(board.id);
      }),
    );
    return open;
  }

  /** One that only has some of the boards can't open more by being here. */
  private canAgentOpen(
    workspaceId: number,
    userId: string,
    boardId: number | null,
  ) {
    const only = agentBoardIds(userId, workspaceId);
    return !only || (boardId !== null && only.includes(boardId));
  }

  async open(input: {
    workspacePublicId: string;
    memberPublicId?: string;
    userId: string;
  }) {
    const { userId } = input;
    const workspace = await this.workspace(input.workspacePublicId, userId);
    const isAdmin = await isWorkspaceAdmin(db, userId, workspace.id);
    const people = await forYouRepo.getPeople(db, workspace.id);
    const person = people.find((one) =>
      input.memberPublicId
        ? one.memberPublicId === input.memberPublicId
        : one.userId === userId,
    );
    if (!isAdmin && person?.userId !== userId)
      throw new ForbiddenException(
        "Only workspace admins can open someone else's For you area",
      );
    if (!person) throw new NotFoundException("Member not found");
    if (!this.canAgentOpen(workspace.id, userId, person.boardId))
      throw new ForbiddenException(
        "This agent only has some of the boards here, and this For you area isn't one of them. Its owner can add it in Settings, under Agents.",
      );

    const area = await forYouRepo.openArea(db, workspace.id, {
      id: person.userId,
      name: person.name,
    });
    return {
      boardPublicId: area.publicId,
      person: await assertFound(
        whoseArea(
          { workspaceId: workspace.id, forYouUserId: person.userId },
          userId,
        ),
        "Member not found",
      ),
    };
  }

  async getPeople(input: { workspacePublicId: string; userId: string }) {
    const { userId } = input;
    const workspace = await this.workspace(input.workspacePublicId, userId);
    const isAdmin = await isWorkspaceAdmin(db, userId, workspace.id);
    const people = await forYouRepo.getPeople(db, workspace.id);
    const resolveAvatarUrl = createAvatarUrlResolver();
    return {
      results: await Promise.all(
        people
          .filter(
            (person) =>
              (isAdmin || person.userId === userId) &&
              this.canAgentOpen(workspace.id, userId, person.boardId),
          )
          .map(async (person) => ({
            memberPublicId: person.memberPublicId,
            name: person.name ?? person.email,
            image: person.image && (await resolveAvatarUrl(person.image)),
            isYou: person.userId === userId,
            boardPublicId: person.boardPublicId,
          })),
      ),
    };
  }

  async getTasks(input: {
    boardPublicId: string;
    timeZone: string;
    userId: string;
  }) {
    const { userId } = input;
    const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
      db,
      input.boardPublicId,
    );
    if (!board || board.deletedAt)
      throw new NotFoundException("Board not found");
    await assertPermission(db, userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, userId, board);
    const person = await whoseArea(board, userId);
    if (!board.forYouUserId || !person)
      throw new NotFoundException("This board isn't a For you area");

    const whose = {
      userId: board.forYouUserId,
      workspaceId: board.workspaceId,
    };
    const [workspace, tasks, pages] = await Promise.all([
      workspaceRepo.getById(db, board.workspaceId),
      forYouRepo.getTasks(db, whose),
      forYouRepo.getWaitingPages(db, {
        ...whose,
        today: dayIn(input.timeZone)(new Date()),
      }),
    ]);
    // Theirs, as far as whoever looks can go there too.
    const open = await this.openTo(
      [...new Set([board.forYouUserId, userId])],
      [...tasks, ...pages].map((row) => row.board),
    );
    const resolveAvatarUrl = createAvatarUrlResolver();
    const image = async (key: string | null) =>
      key && (await resolveAvatarUrl(key));

    return {
      person,
      cardPrefix: workspace?.cardPrefix ?? "",
      canCheckOff: await hasPermission(
        db,
        userId,
        board.workspaceId,
        "card:edit",
      ),
      pages: await Promise.all(
        pages
          .filter((page) => open.has(page.board.id))
          .map(async (page) => ({
            publicId: page.publicId,
            name: page.name,
            board: {
              publicId: page.board.publicId,
              name: page.board.name,
              isForYou: !!page.board.forYouUserId,
              isPagesArea: page.board.isPagesArea,
            },
            questionPublicIds: page.questions.map(({ publicId }) => publicId),
            askedBy: await Promise.all(
              askers(page).map(async ({ author, by }) => ({
                name: author.name,
                image: await image(author.image),
                agent: by && {
                  name: by.agent.name,
                  tool: by.tool,
                  image: await image(by.agent.image),
                },
              })),
            ),
            since: page.since.toISOString(),
            dueDate:
              page.questions
                .flatMap(({ dueDate }) => dueDate ?? [])
                .sort()[0] ?? null,
          })),
      ),
      tasks: tasks
        .filter((task) => open.has(task.board.id))
        .sort(byDueDate)
        .map((task) => ({
          type: task.type,
          publicId: task.publicId,
          title: task.title,
          dueDate: task.dueDate?.toISOString() ?? null,
          createdAt: task.createdAt.toISOString(),
          card: task.card,
          board: { publicId: task.board.publicId, name: task.board.name },
        })),
    };
  }

  async getCounts(input: { timeZone: string; userId: string }) {
    const { userId } = input;
    const day = dayIn(input.timeZone);
    const today = day(new Date());
    const [workspaces, tasks, pages] = await Promise.all([
      workspaceRepo.getAllByUserId(db, userId),
      forYouRepo.getTasks(db, { userId }),
      forYouRepo.getWaitingPages(db, { userId, today }),
    ]);
    const due = tasks.flatMap((task) =>
      task.dueDate && day(task.dueDate) <= today
        ? [{ ...task, day: day(task.dueDate) }]
        : [],
    );
    const open = await this.openTo(
      [userId],
      [...due, ...pages].map((row) => row.board),
    );
    return {
      results: workspaces.map(({ workspace: { publicId } }) => {
        const here = due.filter(
          (task) =>
            task.workspace.publicId === publicId && open.has(task.board.id),
        );
        return {
          workspacePublicId: publicId,
          pages: pages.filter(
            ({ board }) =>
              board.workspace.publicId === publicId && open.has(board.id),
          ).length,
          late: here.filter((task) => task.day < today).length,
          today: here.filter((task) => task.day === today).length,
        };
      }),
    };
  }
}
