import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";

import { agentActingAs } from "@kan/db/agent-context";
import * as agentNoteRepo from "@kan/db/repository/pageAgentNote.repo";
import { questionIdsIn } from "@kan/shared/questions";

import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { BoardTabService } from "../board-tab/board-tab.service.js";
import { toAgentNote } from "./agent-note.util.js";

/**
 * Fork addition. What agents write on a page for each other. Everyone who can
 * open the page gets the notes with it. Only the agent that wrote one changes
 * it, and whoever can write on the page can delete it.
 */
@Injectable()
export class PageAgentNoteService {
  constructor(private readonly boardTabService: BoardTabService) {}

  async saveNote(input: {
    pagePublicId: string;
    content: string;
    basedOn: string | null;
    userId: string;
  }) {
    const { pagePublicId, content, basedOn, userId } = input;
    const page = await this.boardTabService.page(
      pagePublicId,
      userId,
      "card:edit",
    );
    const agent = agentActingAs(userId);
    if (!agent)
      throw new ForbiddenException(
        "Only an agent with a key of its own can leave a note for agents. Write it in the page's text or in a comment.",
      );
    // Nobody would see it there to answer it.
    if (questionIdsIn(content).length)
      throw new BadRequestException(
        "A question can't be in a note for agents. Leave it in the page's text.",
      );
    const publicId = await agentNoteRepo.save(db, {
      tabId: page.id,
      agentId: agent.agentId,
      agentConnectionId: agent.connectionId,
      content,
      basedOn,
      createdBy: userId,
    });
    if (!publicId)
      throw new ConflictException({
        code: "agent_note_changed",
        message:
          "Nothing was saved, because your note on this page isn't the one you gave. Read the page again and write your note from the one that is there.",
      });
    publishBoardChange(page.board.id, undefined, page.publicId);
    return toAgentNote(
      await assertFound(
        agentNoteRepo.getOnPage(db, { tabId: page.id, publicId }),
        "Note not found",
      ),
      userId,
    );
  }

  async delete(input: {
    pagePublicId: string;
    notePublicId: string;
    userId: string;
  }) {
    const { pagePublicId, notePublicId, userId } = input;
    const page = await this.boardTabService.page(
      pagePublicId,
      userId,
      "card:edit",
    );
    const find = () =>
      assertFound(
        agentNoteRepo.getOnPage(db, { tabId: page.id, publicId: notePublicId }),
        `Note with public ID ${notePublicId} not found. It may have been changed or deleted`,
      );
    const note = await find();
    const agent = agentActingAs(userId);
    if (agent && note.agentId !== agent.agentId)
      throw new ForbiddenException(
        "An agent can only delete its own note. People delete the others.",
      );
    const isRemoved = await agentNoteRepo.remove(db, {
      id: note.id,
      deletedBy: userId,
    });
    // Changed in between: what is there now is another note.
    if (!isRemoved) await find();
    publishBoardChange(page.board.id, undefined, page.publicId);
    return { success: true };
  }
}
