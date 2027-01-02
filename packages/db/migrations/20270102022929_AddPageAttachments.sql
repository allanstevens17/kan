CREATE TABLE "page_attachment" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"tabId" bigint NOT NULL,
	"originalFilename" varchar(255) NOT NULL,
	"contentType" varchar(100) NOT NULL,
	"size" bigint NOT NULL,
	"s3Key" varchar(500) NOT NULL,
	"createdBy" uuid,
	"agentConnectionId" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	"deletedBy" uuid,
	CONSTRAINT "page_attachment_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "page_attachment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "page_attachment" ADD CONSTRAINT "page_attachment_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_attachment" ADD CONSTRAINT "page_attachment_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_attachment" ADD CONSTRAINT "page_attachment_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_attachment" ADD CONSTRAINT "page_attachment_deletedBy_user_id_fk" FOREIGN KEY ("deletedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_attachment_tab_idx" ON "page_attachment" USING btree ("tabId","id");