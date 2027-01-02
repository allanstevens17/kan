CREATE TABLE "page_upkeep" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tabId" bigint NOT NULL,
	"agentId" bigint NOT NULL,
	"every" varchar(10) NOT NULL,
	"day" integer,
	"time" varchar(5) NOT NULL,
	"timeZone" varchar(64) NOT NULL,
	"until" varchar(10),
	"job" text NOT NULL,
	"doneAt" timestamp NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	"deletedBy" uuid
);
--> statement-breakpoint
ALTER TABLE "page_upkeep" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "page_upkeep" ADD CONSTRAINT "page_upkeep_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_upkeep" ADD CONSTRAINT "page_upkeep_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_upkeep" ADD CONSTRAINT "page_upkeep_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_upkeep" ADD CONSTRAINT "page_upkeep_deletedBy_user_id_fk" FOREIGN KEY ("deletedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "page_upkeep_one_for_each_page" ON "page_upkeep" USING btree ("tabId") WHERE "page_upkeep"."deletedAt" is null;--> statement-breakpoint
CREATE INDEX "page_upkeep_agent_idx" ON "page_upkeep" USING btree ("agentId");