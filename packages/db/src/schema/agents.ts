// Fork addition: agents that act for a person, and the tools connected to them.
import { relations } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import type { AgentWorkspaceAccess } from "../agent-context";
import { apikey } from "./auth";
import { boards } from "./boards";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const agentTools = ["claude-code", "codex", "grokbot", "other"] as const;
export type AgentTool = (typeof agentTools)[number];

/** What an agent may reach and do. It never gets more than its owner has. */
export const agents = pgTable(
  "agent",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 40 }),
    image: varchar("image", { length: 255 }),
    // Applies to workspaces without a row below, so to new ones too.
    otherWorkspaces: varchar("otherWorkspaces", { length: 10 })
      .$type<"all" | "none">()
      .notNull(),
    canDelete: boolean("canDelete").notNull().default(false),
    canManagePeople: boolean("canManagePeople").notNull().default(false),
    canManageSettings: boolean("canManageSettings").notNull().default(false),
    // Off, only the owner may assign cards to it. Whoever can is giving work to
    // something that reaches what its owner reaches.
    othersCanAssign: boolean("othersCanAssign").notNull().default(false),
    pausedAt: timestamp("pausedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [index("agent_user_idx").on(table.userId)],
).enableRLS();

export const agentWorkspaces = pgTable(
  "agent_workspace",
  {
    agentId: bigint("agentId", { mode: "number" })
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    workspaceId: bigint("workspaceId", { mode: "number" })
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    access: varchar("access", { length: 10 })
      .$type<AgentWorkspaceAccess>()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.workspaceId] })],
).enableRLS();

export const agentBoards = pgTable(
  "agent_board",
  {
    agentId: bigint("agentId", { mode: "number" })
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    boardId: bigint("boardId", { mode: "number" })
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.boardId] })],
).enableRLS();

/** One tool using an agent, with a key of its own. */
export const agentConnections = pgTable(
  "agent_connection",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    agentId: bigint("agentId", { mode: "number" })
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    tool: varchar("tool", { length: 20 }).$type<AgentTool>().notNull(),
    /** What the kan command calls it on the computer it is set up on. */
    profile: varchar("profile", { length: 60 }).notNull(),
    apiKeyId: bigint("apiKeyId", { mode: "number" })
      .unique()
      .references(() => apikey.id, { onDelete: "set null" }),
    // A one-time code the installer swaps for the key. Only its hash is kept.
    setupCodeHash: varchar("setupCodeHash", { length: 64 }).unique(),
    setupExpiresAt: timestamp("setupExpiresAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [index("agent_connection_agent_idx").on(table.agentId)],
).enableRLS();

export const agentsRelations = relations(agents, ({ one, many }) => ({
  user: one(users, {
    fields: [agents.userId],
    references: [users.id],
    relationName: "agentUser",
  }),
  workspaces: many(agentWorkspaces),
  boards: many(agentBoards),
  connections: many(agentConnections),
}));

export const agentWorkspacesRelations = relations(
  agentWorkspaces,
  ({ one }) => ({
    agent: one(agents, {
      fields: [agentWorkspaces.agentId],
      references: [agents.id],
    }),
    workspace: one(workspaces, {
      fields: [agentWorkspaces.workspaceId],
      references: [workspaces.id],
    }),
  }),
);

export const agentBoardsRelations = relations(agentBoards, ({ one }) => ({
  agent: one(agents, {
    fields: [agentBoards.agentId],
    references: [agents.id],
  }),
  board: one(boards, {
    fields: [agentBoards.boardId],
    references: [boards.id],
  }),
}));

export const agentConnectionsRelations = relations(
  agentConnections,
  ({ one }) => ({
    agent: one(agents, {
      fields: [agentConnections.agentId],
      references: [agents.id],
    }),
    apiKey: one(apikey, {
      fields: [agentConnections.apiKeyId],
      references: [apikey.id],
    }),
  }),
);
