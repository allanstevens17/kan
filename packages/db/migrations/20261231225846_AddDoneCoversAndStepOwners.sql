ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.completed';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.uncompleted';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.cover.added';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.cover.removed';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.checklist.item.assigned';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.checklist.item.unassigned';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.checklist.item.dueDate.updated';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.checklist.item.dueDate.removed';--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "completedAt" timestamp;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "completedBy" uuid;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "coverAttachmentId" bigint;--> statement-breakpoint
ALTER TABLE "card_checklist_item" ADD COLUMN "workspaceMemberId" bigint;--> statement-breakpoint
ALTER TABLE "card_checklist_item" ADD COLUMN "agentId" bigint;--> statement-breakpoint
ALTER TABLE "card_checklist_item" ADD COLUMN "dueDate" timestamp;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_completedBy_user_id_fk" FOREIGN KEY ("completedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_coverAttachmentId_card_attachment_id_fk" FOREIGN KEY ("coverAttachmentId") REFERENCES "public"."card_attachment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_checklist_item" ADD CONSTRAINT "card_checklist_item_workspaceMemberId_workspace_members_id_fk" FOREIGN KEY ("workspaceMemberId") REFERENCES "public"."workspace_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_checklist_item" ADD CONSTRAINT "card_checklist_item_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_checklist_item_agent_idx" ON "card_checklist_item" USING btree ("agentId") WHERE "card_checklist_item"."agentId" is not null;--> statement-breakpoint
CREATE INDEX "card_checklist_item_member_idx" ON "card_checklist_item" USING btree ("workspaceMemberId") WHERE "card_checklist_item"."workspaceMemberId" is not null;