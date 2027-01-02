ALTER TABLE "board_tab" ADD COLUMN "parentId" bigint;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "isPagesArea" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "board_tab" ADD CONSTRAINT "board_tab_parentId_board_tab_id_fk" FOREIGN KEY ("parentId") REFERENCES "public"."board_tab"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_tab_parent_idx" ON "board_tab" USING btree ("parentId");--> statement-breakpoint
CREATE UNIQUE INDEX "board_pages_area_idx" ON "board" USING btree ("workspaceId") WHERE "board"."isPagesArea";