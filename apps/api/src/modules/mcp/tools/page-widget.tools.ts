import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import {
  WidgetGuideQuerySchema,
  WidgetGuideResponseDto,
} from "../../agent-guide/dto/agent-guide.dto.js";
import { writeWidgetGuide } from "../../agent-guide/widget-guide.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import {
  ChangeWidgetSchema,
  WidgetChangedDto,
} from "../../board-tab/dto/board-tab.dto.js";
import {
  MyUpkeepDto,
  SaveUpkeepSchema,
  UpkeepDto,
  UpkeepStoppedDto,
} from "../../page-upkeep/dto/page-upkeep.dto.js";
import { PageUpkeepService } from "../../page-upkeep/page-upkeep.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { pagePublicId } from "./public-ids.js";

const PageSchema = z.object({ pagePublicId });
const ChangeSchema = ChangeWidgetSchema.extend({
  pagePublicId,
  name: z.string().describe("The widget's name, as in the page's text."),
});
const KeepSchema = SaveUpkeepSchema.safeExtend({ pagePublicId });

type McpRequest = { user?: unknown } | undefined;

/** Fork addition. */
@UseFilters(McpExceptionFilter)
@McpController()
export class PageWidgetTools {
  constructor(
    private readonly boardTabService: BoardTabService,
    private readonly upkeepService: PageUpkeepService,
  ) {}

  @Tool({
    name: "get_widget_guide",
    description:
      "How to put figures, charts, lists, live cards, pictures, video, sound, other sites and pages of your own on a page, and keep them up to date. Read it before you make a dashboard, a report or a mockup. Give a type for all its parts and an example.",
    parameters: WidgetGuideQuerySchema,
  })
  @McpResponse(WidgetGuideResponseDto)
  getWidgetGuide(
    @Payload() args: z.infer<typeof WidgetGuideQuerySchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    requireMcpUser(rawRequest);
    return { text: writeWidgetGuide(args.type) };
  }

  @Tool({
    name: "change_widget",
    description:
      "Change one widget on a page by its name, such as its items, series or data, and nothing else on the page. The way to bring a dashboard up to date.",
    parameters: ChangeSchema,
  })
  @McpResponse(WidgetChangedDto)
  async changeWidget(
    @Payload() args: z.infer<typeof ChangeSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.changeWidget({ ...args, userId: user.id });
  }

  @Tool({
    name: "keep_page",
    description:
      "Say how often you bring a page up to date. People see it on the page, and when it is late. Kan can't start you, so set up your own schedule for the same times too. Call it again to change it.",
    parameters: KeepSchema,
  })
  @McpResponse(UpkeepDto)
  async keepPage(
    @Payload() args: z.infer<typeof KeepSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.upkeepService.keep({ ...args, userId: user.id });
  }

  @Tool({
    name: "mark_page_kept",
    description:
      "Say that a page you keep up to date is still right, when you looked and there was nothing to save. Saving it says so by itself.",
    parameters: PageSchema,
  })
  @McpResponse(UpkeepDto)
  async markPageKept(
    @Payload() args: z.infer<typeof PageSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.upkeepService.markDone({ ...args, userId: user.id });
  }

  @Tool({
    name: "stop_keeping_page",
    description: "Stop bringing a page up to date. The page stays as it is.",
    parameters: PageSchema,
  })
  @McpResponse(UpkeepStoppedDto)
  async stopKeepingPage(
    @Payload() args: z.infer<typeof PageSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.upkeepService.stop({ ...args, userId: user.id });
  }

  @Tool({
    name: "list_kept_pages",
    description:
      "List the pages you keep up to date, with what to do on each and which are due now.",
    parameters: z.object({}),
  })
  @McpResponse(MyUpkeepDto)
  async listKeptPages(
    @Payload() _args: object,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    return this.upkeepService.getMine(requireMcpUser(rawRequest).id);
  }
}
