CREATE TABLE "github_user" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"userId" uuid NOT NULL,
	"githubId" bigint NOT NULL,
	"login" varchar(255) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "github_user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "github_user" ADD CONSTRAINT "github_user_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "github_user_user_github_idx" ON "github_user" USING btree ("userId","githubId");