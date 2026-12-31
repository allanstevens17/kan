// Fork addition: what people want agents to know before they touch a board.
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./users";
import { workspaces } from "./workspaces";

/**
 * One row per saved version, so an overwrite can always be taken back. The
 * newest row is the current guide. A guide belongs to a workspace (what its
 * boards mean, written by its admins) or to a person (how they want agents
 * working for them to behave), never both.
 */
export const agentGuides = pgTable(
  "agent_guide",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    workspaceId: bigint("workspaceId", { mode: "number" }).references(
      () => workspaces.id,
      { onDelete: "cascade" },
    ),
    userId: uuid("userId").references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [
    index("agent_guide_workspace_idx").on(table.workspaceId, table.id),
    index("agent_guide_user_idx").on(table.userId, table.id),
    check(
      "agent_guide_one_owner",
      sql`num_nonnulls(${table.workspaceId}, ${table.userId}) = 1`,
    ),
  ],
).enableRLS();

export const agentGuidesRelations = relations(agentGuides, ({ one }) => ({
  author: one(users, {
    fields: [agentGuides.createdBy],
    references: [users.id],
    relationName: "agentGuideAuthor",
  }),
}));
