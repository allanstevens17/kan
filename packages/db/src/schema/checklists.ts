import { relations, sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { agents } from "./agents";
import { cards } from "./cards";
import { positionKey } from "./position";
import { users } from "./users";
import { workspaceMembers } from "./workspaces";

export const checklists = pgTable(
  "card_checklist",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    index: integer("index").notNull().default(0),
    position: positionKey("position"),
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("card_checklist_card_index_idx").on(table.cardId, table.index),
    index("card_checklist_card_position_idx")
      .on(table.cardId, table.position)
      .where(sql`${table.deletedAt} is null`),
  ],
).enableRLS();

export const checklistsRelations = relations(checklists, ({ one, many }) => ({
  card: one(cards, {
    fields: [checklists.cardId],
    references: [cards.id],
    relationName: "checklistsCard",
  }),
  createdBy: one(users, {
    fields: [checklists.createdBy],
    references: [users.id],
    relationName: "checklistsCreatedByUser",
  }),
  deletedBy: one(users, {
    fields: [checklists.deletedBy],
    references: [users.id],
    relationName: "checklistsDeletedByUser",
  }),
  items: many(checklistItems),
}));

export const checklistItems = pgTable(
  "card_checklist_item",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    title: varchar("title", { length: 500 }).notNull(),
    completed: boolean("completed").notNull().default(false),
    // Fork additions: whose step it is, a member or an agent but never both,
    // and when it is due.
    workspaceMemberId: bigint("workspaceMemberId", {
      mode: "number",
    }).references(() => workspaceMembers.id, { onDelete: "set null" }),
    agentId: bigint("agentId", { mode: "number" }).references(() => agents.id, {
      onDelete: "set null",
    }),
    dueDate: timestamp("dueDate"),
    index: integer("index").notNull().default(0),
    position: positionKey("position"),
    checklistId: bigint("checklistId", { mode: "number" })
      .notNull()
      .references(() => checklists.id, { onDelete: "cascade" }),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("card_checklist_item_checklist_index_idx").on(
      table.checklistId,
      table.index,
    ),
    index("card_checklist_item_checklist_position_idx")
      .on(table.checklistId, table.position)
      .where(sql`${table.deletedAt} is null`),
    index("card_checklist_item_agent_idx")
      .on(table.agentId)
      .where(sql`${table.agentId} is not null`),
    index("card_checklist_item_member_idx")
      .on(table.workspaceMemberId)
      .where(sql`${table.workspaceMemberId} is not null`),
  ],
).enableRLS();

export const checklistItemsRelations = relations(checklistItems, ({ one }) => ({
  checklist: one(checklists, {
    fields: [checklistItems.checklistId],
    references: [checklists.id],
    relationName: "checklistItemsChecklist",
  }),
  member: one(workspaceMembers, {
    fields: [checklistItems.workspaceMemberId],
    references: [workspaceMembers.id],
    relationName: "checklistItemsMember",
  }),
  agent: one(agents, {
    fields: [checklistItems.agentId],
    references: [agents.id],
    relationName: "checklistItemsAgent",
  }),
  createdBy: one(users, {
    fields: [checklistItems.createdBy],
    references: [users.id],
    relationName: "checklistItemsCreatedByUser",
  }),
  deletedBy: one(users, {
    fields: [checklistItems.deletedBy],
    references: [users.id],
    relationName: "checklistItemsDeletedByUser",
  }),
}));
