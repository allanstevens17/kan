import { Module } from "@nestjs/common";

import { AgentGuideModule } from "../agent-guide/agent-guide.module.js";
import { AgentModule } from "../agent/agent.module.js";
import { AttachmentModule } from "../attachment/attachment.module.js";
import { BoardMemberModule } from "../board-member/board-member.module.js";
import { BoardTabModule } from "../board-tab/board-tab.module.js";
import { BoardModule } from "../board/board.module.js";
import { CardModule } from "../card/card.module.js";
import { ChecklistModule } from "../checklist/checklist.module.js";
import { FeedbackModule } from "../feedback/feedback.module.js";
import { ForYouModule } from "../for-you/for-you.module.js";
import { GitHubModule } from "../github/github.module.js";
import { LabelModule } from "../label/label.module.js";
import { ListModule } from "../list/list.module.js";
import { MemberModule } from "../member/member.module.js";
import { PageAgentNoteModule } from "../page-agent-note/page-agent-note.module.js";
import { PageAttachmentModule } from "../page-attachment/page-attachment.module.js";
import { PageUpkeepModule } from "../page-upkeep/page-upkeep.module.js";
import { PagesAreaModule } from "../pages-area/pages-area.module.js";
import { PermissionModule } from "../permission/permission.module.js";
import { QuestionModule } from "../question/question.module.js";
import { UserModule } from "../user/user.module.js";
import { WebhookModule } from "../webhook/webhook.module.js";
import { WorkspaceModule } from "../workspace/workspace.module.js";
import { McpHttpController } from "./mcp.controller.js";
import { AgentGuideTools } from "./tools/agent-guide.tools.js";
import { AttachmentTools } from "./tools/attachment.tools.js";
import { BoardMemberTools } from "./tools/board-member.tools.js";
import { BoardTabTools } from "./tools/board-tab.tools.js";
import { BoardTools } from "./tools/board.tools.js";
import { CardTools } from "./tools/card.tools.js";
import { ChecklistTools } from "./tools/checklist.tools.js";
import { FeedbackTools } from "./tools/feedback.tools.js";
import { ForYouTools } from "./tools/for-you.tools.js";
import { GitHubTools } from "./tools/github.tools.js";
import { LabelTools } from "./tools/label.tools.js";
import { ListTools } from "./tools/list.tools.js";
import { MemberTools } from "./tools/member.tools.js";
import { PageAgentNoteTools } from "./tools/page-agent-note.tools.js";
import { PageAttachmentTools } from "./tools/page-attachment.tools.js";
import { PageWidgetTools } from "./tools/page-widget.tools.js";
import { PagesAreaTools } from "./tools/pages-area.tools.js";
import { PermissionTools } from "./tools/permission.tools.js";
import { QuestionTools } from "./tools/question.tools.js";
import { UserTools } from "./tools/user.tools.js";
import { WebhookTools } from "./tools/webhook.tools.js";
import { WorkspaceTools } from "./tools/workspace.tools.js";

@Module({
  imports: [
    AgentGuideModule,
    AgentModule,
    AttachmentModule,
    BoardModule,
    BoardMemberModule,
    BoardTabModule,
    CardModule,
    ChecklistModule,
    FeedbackModule,
    ForYouModule,
    GitHubModule,
    LabelModule,
    ListModule,
    MemberModule,
    PageAgentNoteModule,
    PageUpkeepModule,
    PageAttachmentModule,
    PagesAreaModule,
    PermissionModule,
    QuestionModule,
    UserModule,
    WebhookModule,
    WorkspaceModule,
  ],
  controllers: [
    McpHttpController,
    AgentGuideTools,
    AttachmentTools,
    BoardTools,
    BoardMemberTools,
    BoardTabTools,
    CardTools,
    ChecklistTools,
    FeedbackTools,
    ForYouTools,
    GitHubTools,
    LabelTools,
    ListTools,
    MemberTools,
    PageAgentNoteTools,
    PageWidgetTools,
    PageAttachmentTools,
    PagesAreaTools,
    PermissionTools,
    QuestionTools,
    UserTools,
    WebhookTools,
    WorkspaceTools,
  ],
})
export class McpModule {}
