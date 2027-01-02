import { Body, Delete, Param, Put } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import { AgentNoteDto, SaveAgentNoteDto } from "./dto/page-agent-note.dto.js";
import { PageAgentNoteService } from "./page-agent-note.service.js";

@AuthenticatedController("Pages", "pages/:pagePublicId/agent-notes")
@ApiParam({ name: "pagePublicId" })
export class PageAgentNoteController {
  constructor(private readonly service: PageAgentNoteService) {}

  @Put()
  @ApiOperation({
    operationId: "saveAgentNote",
    summary:
      "Save your note for other agents on a page. Only for agents; the notes are read with the page",
  })
  @ZodResponse({ status: 200, type: AgentNoteDto })
  async save(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Body() body: SaveAgentNoteDto,
  ) {
    return this.service.saveNote({ ...body, pagePublicId, userId: user.id });
  }

  @Delete(":notePublicId")
  @ApiOperation({
    operationId: "deleteAgentNote",
    summary:
      "Delete a note for agents from a page. Agents can only delete their own",
  })
  @ApiParam({ name: "notePublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("notePublicId") notePublicId: string,
  ): Promise<void> {
    await this.service.delete({ pagePublicId, notePublicId, userId: user.id });
  }
}
