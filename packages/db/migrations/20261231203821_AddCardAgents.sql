CREATE TABLE "_card_agents" (
	"cardId" bigint NOT NULL,
	"agentId" bigint NOT NULL,
	"assignedBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "_card_agents_cardId_agentId_pk" PRIMARY KEY("cardId","agentId")
);
--> statement-breakpoint
ALTER TABLE "_card_agents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent" ADD COLUMN "image" varchar(255);--> statement-breakpoint
ALTER TABLE "agent" ADD COLUMN "othersCanAssign" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "assignedAgentId" bigint;--> statement-breakpoint
ALTER TABLE "_card_agents" ADD CONSTRAINT "_card_agents_cardId_card_id_fk" FOREIGN KEY ("cardId") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "_card_agents" ADD CONSTRAINT "_card_agents_agentId_agent_id_fk" FOREIGN KEY ("agentId") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "_card_agents" ADD CONSTRAINT "_card_agents_assignedBy_user_id_fk" FOREIGN KEY ("assignedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_agent_agent_idx" ON "_card_agents" USING btree ("agentId");--> statement-breakpoint
ALTER TABLE "card_activity" ADD CONSTRAINT "card_activity_assignedAgentId_agent_id_fk" FOREIGN KEY ("assignedAgentId") REFERENCES "public"."agent"("id") ON DELETE set null ON UPDATE no action;