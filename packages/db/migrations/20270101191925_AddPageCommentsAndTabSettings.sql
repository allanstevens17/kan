CREATE TABLE "page_comment" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"tabId" bigint NOT NULL,
	"comment" text NOT NULL,
	"createdBy" uuid,
	"agentConnectionId" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp,
	"deletedAt" timestamp,
	"deletedBy" uuid,
	CONSTRAINT "page_comment_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "page_comment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "board_tab" ADD COLUMN "isDefault" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "board_tab" ADD COLUMN "isNarrow" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "page_comment" ADD CONSTRAINT "page_comment_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_comment" ADD CONSTRAINT "page_comment_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_comment" ADD CONSTRAINT "page_comment_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_comment" ADD CONSTRAINT "page_comment_deletedBy_user_id_fk" FOREIGN KEY ("deletedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_comment_tab_idx" ON "page_comment" USING btree ("tabId","id");