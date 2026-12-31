CREATE TABLE "agent_board" (
	"agentId" bigint NOT NULL,
	"boardId" bigint NOT NULL,
	CONSTRAINT "agent_board_agentId_boardId_pk" PRIMARY KEY("agentId","boardId")
);
--> statement-breakpoint
ALTER TABLE "agent_board" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_connection" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"agentId" bigint NOT NULL,
	"tool" varchar(20) NOT NULL,
	"profile" varchar(60) NOT NULL,
	"apiKeyId" bigint,
	"setupCodeHash" varchar(64),
	"setupExpiresAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	CONSTRAINT "agent_connection_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "agent_connection_apiKeyId_unique" UNIQUE("apiKeyId"),
	CONSTRAINT "agent_connection_setupCodeHash_unique" UNIQUE("setupCodeHash")
);
--> statement-breakpoint
ALTER TABLE "agent_connection" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_workspace" (
	"agentId" bigint NOT NULL,
	"workspaceId" bigint NOT NULL,
	"access" varchar(10) NOT NULL,
	CONSTRAINT "agent_workspace_agentId_workspaceId_pk" PRIMARY KEY("agentId","workspaceId")
);
--> statement-breakpoint
ALTER TABLE "agent_workspace" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"userId" uuid NOT NULL,
	"name" varchar(40),
	"otherWorkspaces" varchar(10) NOT NULL,
	"canDelete" boolean DEFAULT false NOT NULL,
	"canManagePeople" boolean DEFAULT false NOT NULL,
	"canManageSettings" boolean DEFAULT false NOT NULL,
	"pausedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp,
	"deletedAt" timestamp,
	CONSTRAINT "agent_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "agent" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "agentConnectionId" bigint;--> statement-breakpoint
ALTER TABLE "agent_board" ADD CONSTRAINT "agent_board_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_board" ADD CONSTRAINT "agent_board_boardId_board_id_fk" FOREIGN KEY ("boardId") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_connection" ADD CONSTRAINT "agent_connection_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_connection" ADD CONSTRAINT "agent_connection_apiKeyId_apiKey_id_fk" FOREIGN KEY ("apiKeyId") REFERENCES "public"."apiKey"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workspace" ADD CONSTRAINT "agent_workspace_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workspace" ADD CONSTRAINT "agent_workspace_workspaceId_workspace_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent" ADD CONSTRAINT "agent_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_connection_agent_idx" ON "agent_connection" USING btree ("agentId");--> statement-breakpoint
CREATE INDEX "agent_user_idx" ON "agent" USING btree ("userId");--> statement-breakpoint
ALTER TABLE "card_activity" ADD CONSTRAINT "card_activity_agentConnectionId_agent_connection_id_fk" FOREIGN KEY ("agentConnectionId") REFERENCES "public"."agent_connection"("id") ON DELETE set null ON UPDATE no action;