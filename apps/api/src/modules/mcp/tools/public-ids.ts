import { z } from "zod";

const publicId = (entity: string, source: string) =>
  z
    .string()
    .min(12)
    .describe(
      `The ${entity}'s 12-character public ID (not its name). ${source}`,
    );

export const workspacePublicId = publicId(
  "workspace",
  "Get it from list_workspaces or find_workspace_by_name.",
);
export const boardPublicId = publicId(
  "board",
  "Get it from list_boards or find_board_by_name.",
);
export const listPublicId = publicId("list", "Get it from get_board.");
export const cardPublicId = publicId(
  "card",
  "Get it from get_board or search_workspace.",
);
export const pagePublicId = publicId(
  "page",
  "Get it from the tabs in get_board, or from get_pages_area.",
);
export const questionPublicId = publicId(
  "question",
  "Get it from list_page_questions or list_asked_questions.",
);
export const labelPublicId = publicId("label", "Get it from get_board.");
export const checklistPublicId = publicId("checklist", "Get it from get_card.");
export const checklistItemPublicId = publicId(
  "checklist item",
  "Get it from get_card.",
);
export const commentPublicId = publicId(
  "comment",
  "Get it from get_card or get_card_activities.",
);
export const attachmentPublicId = publicId(
  "attachment",
  "Get it from get_card.",
);
export const pageAttachmentPublicId = publicId(
  "page attachment",
  "Get it from list_page_attachments.",
);
export const agentNotePublicId = publicId(
  "note",
  "Get it from agentNotes in get_page.",
);
export const webhookPublicId = publicId(
  "webhook",
  "Get it from list_webhooks.",
);
export const rolePublicId = publicId(
  "role",
  "Get it from get_workspace_roles.",
);
export const memberPublicId = publicId(
  "workspace member (not the user ID)",
  "Get it from get_workspace.",
);
export const workspaceMemberPublicId = memberPublicId;
export const agentPublicId = publicId(
  "agent",
  "Get it from list_board_agents.",
);
export const workspaceSlug = z
  .string()
  .min(1)
  .describe("The workspace's URL slug, e.g. 'acme' in kan.bn/acme.");
