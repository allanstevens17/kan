CREATE TABLE "github_connection" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"workspaceId" bigint NOT NULL,
	"installationId" bigint NOT NULL,
	"account" varchar(255) NOT NULL,
	"repositoryIds" jsonb NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	CONSTRAINT "github_connection_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "github_connection" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "github_file" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"tabId" bigint,
	"cardId" bigint,
	"connectionId" bigint NOT NULL,
	"repositoryId" bigint NOT NULL,
	"repository" varchar(255) NOT NULL,
	"branch" varchar(255),
	"path" text NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	CONSTRAINT "github_file_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "github_file_tabId_unique" UNIQUE("tabId")
);
--> statement-breakpoint
ALTER TABLE "github_file" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "github_connection" ADD CONSTRAINT "github_connection_workspaceId_workspace_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_connection" ADD CONSTRAINT "github_connection_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_file" ADD CONSTRAINT "github_file_tabId_board_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."board_tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_file" ADD CONSTRAINT "github_file_cardId_card_id_fk" FOREIGN KEY ("cardId") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_file" ADD CONSTRAINT "github_file_connectionId_github_connection_id_fk" FOREIGN KEY ("connectionId") REFERENCES "public"."github_connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_file" ADD CONSTRAINT "github_file_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "github_connection_workspace_installation_idx" ON "github_connection" USING btree ("workspaceId","installationId");--> statement-breakpoint
CREATE INDEX "github_file_card_idx" ON "github_file" USING btree ("cardId");