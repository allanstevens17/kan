import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { agentActingAs } from "@kan/db/agent-context";
import * as pageUpkeepRepo from "@kan/db/repository/pageUpkeep.repo";
import { isDue, nextDue } from "@kan/shared/upkeep";

import type { SaveUpkeepDto } from "./dto/page-upkeep.dto.js";
import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { BoardTabService } from "../board-tab/board-tab.service.js";
import { toUpkeep } from "./upkeep.util.js";

interface OnPage {
  pagePublicId: string;
  userId: string;
}

/**
 * Fork addition. An agent says how often it brings a page up to date. Kan keeps
 * the time, tells the agent when it is due and shows people when it is late.
 * Nothing here starts an agent: that is its own schedule's job.
 */
@Injectable()
export class PageUpkeepService {
  constructor(private readonly boardTabService: BoardTabService) {}

  private requireAgent(userId: string) {
    const agent = agentActingAs(userId);
    if (!agent)
      throw new ForbiddenException(
        "Only an agent with a key of its own can keep a page up to date. Ask one to.",
      );
    return agent;
  }

  async keep(input: SaveUpkeepDto & OnPage) {
    const { pagePublicId, userId, ...upkeep } = input;
    const page = await this.boardTabService.page(
      pagePublicId,
      userId,
      "card:edit",
    );
    const isSaved = await pageUpkeepRepo.save(db, {
      ...upkeep,
      day:
        upkeep.every === "week" || upkeep.every === "month" ? upkeep.day : null,
      tabId: page.id,
      agentId: this.requireAgent(userId).agentId,
      createdBy: userId,
    });
    if (!isSaved)
      throw new ConflictException(
        "Another agent keeps this page up to date. It has to stop first, or a person stops it on the page.",
      );
    publishBoardChange(page.board.id, undefined, page.publicId);
    return toUpkeep(
      await assertFound(
        pageUpkeepRepo.getByTabId(db, page.id),
        "It was stopped again",
      ),
      userId,
    );
  }

  /** Looked at, with nothing to change. Saving the page says so by itself. */
  async markDone(input: OnPage) {
    const { pagePublicId, userId } = input;
    const page = await this.boardTabService.page(
      pagePublicId,
      userId,
      "card:edit",
    );
    const { agentId } = this.requireAgent(userId);
    if (!(await pageUpkeepRepo.markDone(db, { tabId: page.id, agentId })))
      throw new NotFoundException("You don't keep this page up to date");
    publishBoardChange(page.board.id, undefined, page.publicId);
    return toUpkeep(
      await assertFound(
        pageUpkeepRepo.getByTabId(db, page.id),
        "It was stopped",
      ),
      userId,
    );
  }

  async stop(input: OnPage) {
    const { pagePublicId, userId } = input;
    const page = await this.boardTabService.page(
      pagePublicId,
      userId,
      "card:edit",
    );
    const upkeep = await assertFound(
      pageUpkeepRepo.getByTabId(db, page.id),
      "No agent keeps this page up to date",
    );
    const agent = agentActingAs(userId);
    if (agent && agent.agentId !== upkeep.agentId)
      throw new ForbiddenException(
        "Another agent keeps this page up to date. Only it or a person can stop that.",
      );
    await pageUpkeepRepo.remove(db, { tabId: page.id, deletedBy: userId });
    publishBoardChange(page.board.id, undefined, page.publicId);
    return { success: true };
  }

  /** What the agent asking keeps up, on pages it can still write on. */
  async getMine(userId: string) {
    const agent = agentActingAs(userId);
    if (!agent) return { results: [] };
    const now = new Date();
    const upkeeps = await pageUpkeepRepo.getByAgentId(db, agent.agentId);
    const found = await Promise.all(
      upkeeps.map(async ({ tab, ...upkeep }) => {
        const dueAt = nextDue(upkeep, upkeep.doneAt);
        if (!dueAt) return null;
        const page = await this.boardTabService
          .page(tab.publicId, userId, "card:edit")
          .catch((error: unknown) => {
            if (
              error instanceof NotFoundException ||
              error instanceof ForbiddenException
            )
              return null;
            throw error;
          });
        return (
          page && {
            every: upkeep.every,
            job: upkeep.job,
            doneAt: upkeep.doneAt.toISOString(),
            dueAt: dueAt.toISOString(),
            isDue: isDue(upkeep.every, dueAt, now),
            page: { publicId: page.publicId, name: page.name ?? "" },
            board: { publicId: page.board.publicId, name: page.board.name },
          }
        );
      }),
    );
    return {
      results: found
        .filter((upkeep) => upkeep !== null)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    };
  }
}
