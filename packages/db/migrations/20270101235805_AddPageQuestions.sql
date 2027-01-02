CREATE TABLE "page_question_event" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"questionId" bigint NOT NULL,
	"type" varchar(16) NOT NULL,
	"revision" integer NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"createdBy" uuid,
	"agentConnectionId" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "page_question_event_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "page_question_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "page_question_person" (
	"questionId" bigint NOT NULL,
	"userId" uuid NOT NULL,
	"laterUntil" date,
	CONSTRAINT "page_question_person_questionId_userId_pk" PRIMARY KEY("questionId","userId")
);
--> statement-breakpoint
ALTER TABLE "page_question_person" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "page_question" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"tabId" bigint NOT NULL,
	"kind" varchar(16) NOT NULL,
	"title" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"next" text DEFAULT '' NOT NULL,
	"waiting" text DEFAULT '' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"isMultiple" boolean DEFAULT false NOT NULL,
	"input" varchar(16) DEFAULT 'text' NOT NULL,
	"dueDate" date,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" varchar(16) DEFAULT 'open' NOT NULL,
	"hasNews" boolean DEFAULT false NOT NULL,
	"createdBy" uuid,
	"agentConnectionId" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "page_question_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "page_question" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "page_question_event" ADD CONSTRAINT "page_question_event_questionId_page_question_id_fk" FOREIGN KEY ("questionId") REFERENCES "public"."page_question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question_event" ADD CONSTRAINT "page_question_event_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question_event" ADD CONSTRAINT "page_question_event_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question_person" ADD CONSTRAINT "page_question_person_questionId_page_question_id_fk" FOREIGN KEY ("questionId") REFERENCES "public"."page_question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question_person" ADD CONSTRAINT "page_question_person_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question" ADD CONSTRAINT "page_question_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question" ADD CONSTRAINT "page_question_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_question" ADD CONSTRAINT "page_question_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_question_event_question_idx" ON "page_question_event" USING btree ("questionId","id");--> statement-breakpoint
CREATE INDEX "page_question_person_user_idx" ON "page_question_person" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "page_question_tab_idx" ON "page_question" USING btree ("tabId");--> statement-breakpoint
CREATE INDEX "page_question_agent_idx" ON "page_question" USING btree ("agentConnectionId");