CREATE TABLE "board_tab" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"boardId" bigint NOT NULL,
	"type" varchar(16) NOT NULL,
	"name" varchar(255),
	"position" text COLLATE "C" NOT NULL,
	"isPublic" boolean DEFAULT false NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	"deletedBy" uuid,
	CONSTRAINT "board_tab_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "board_tab" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "page_version" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"tabId" bigint NOT NULL,
	"content" text NOT NULL,
	"createdBy" uuid,
	"agentConnectionId" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"savedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "page_version_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "page_version" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "board_tab" ADD CONSTRAINT "board_tab_boardId_board_id_fk" FOREIGN KEY ("boardId") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_tab" ADD CONSTRAINT "board_tab_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_tab" ADD CONSTRAINT "board_tab_deletedBy_user_id_fk" FOREIGN KEY ("deletedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_version" ADD CONSTRAINT "page_version_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_version" ADD CONSTRAINT "page_version_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_version" ADD CONSTRAINT "page_version_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_tab_board_position_idx" ON "board_tab" USING btree ("boardId","position");--> statement-breakpoint
CREATE UNIQUE INDEX "board_tab_one_of_each_view" ON "board_tab" USING btree ("boardId","type") WHERE "board_tab"."type" <> 'page';--> statement-breakpoint
CREATE INDEX "page_version_tab_idx" ON "page_version" USING btree ("tabId","id");