CREATE TABLE "agent_guide" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"workspaceId" bigint,
	"userId" uuid,
	"content" text NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "agent_guide_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "agent_guide_one_owner" CHECK (num_nonnulls("agent_guide"."workspaceId", "agent_guide"."userId") = 1)
);
--> statement-breakpoint
ALTER TABLE "agent_guide" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_guide" ADD CONSTRAINT "agent_guide_workspaceId_workspace_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_guide" ADD CONSTRAINT "agent_guide_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_guide" ADD CONSTRAINT "agent_guide_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_guide_workspace_idx" ON "agent_guide" USING btree ("workspaceId","id");--> statement-breakpoint
CREATE INDEX "agent_guide_user_idx" ON "agent_guide" USING btree ("userId","id");