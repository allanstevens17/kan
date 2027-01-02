CREATE TABLE "page_agent_note" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"tabId" bigint NOT NULL,
	"agentId" bigint,
	"agentConnectionId" bigint,
	"content" text NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	"deletedBy" uuid,
	CONSTRAINT "page_agent_note_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "page_agent_note" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "page_agent_note" ADD CONSTRAINT "page_agent_note_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_agent_note" ADD CONSTRAINT "page_agent_note_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_agent_note" ADD CONSTRAINT "page_agent_note_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_agent_note" ADD CONSTRAINT "page_agent_note_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_agent_note" ADD CONSTRAINT "page_agent_note_deletedBy_user_id_fk" FOREIGN KEY ("deletedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_agent_note_tab_idx" ON "page_agent_note" USING btree ("tabId","id");--> statement-breakpoint
CREATE UNIQUE INDEX "page_agent_note_one_for_each_agent" ON "page_agent_note" USING btree ("tabId","agentId") WHERE "page_agent_note"."deletedAt" is null;