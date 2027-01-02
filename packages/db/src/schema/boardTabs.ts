// Fork addition: what a board can be looked at through, in a row of tabs.
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { currentAgent } from "../agent-context";
import { agentConnections, agents } from "./agents";
import { boards } from "./boards";
import { githubFiles } from "./github";
import { positionKey } from "./position";
import { pageQuestions } from "./questions";
import { users } from "./users";

export const boardTabTypes = ["board", "calendar", "page"] as const;
export type BoardTabType = (typeof boardTabTypes)[number];

/** What people see it as. A page that shows a file on GitHub is stored as a
 * page with a row in github_file, and My tasks as the board of a For you area,
 * so that an older version of Kan still knows what to do with them. */
export const boardTabKinds = [...boardTabTypes, "file", "tasks"] as const;
export type BoardTabKind = (typeof boardTabKinds)[number];

/**
 * A board without any rows has its Board and Calendar tabs, in that order. Both
 * get a row, used or not, as soon as anything about the board's tabs changes.
 */
export const boardTabs = pgTable(
  "board_tab",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    boardId: bigint("boardId", { mode: "number" })
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 16 }).$type<BoardTabType>().notNull(),
    // Null for Board and Calendar until someone calls them something else.
    name: varchar("name", { length: 255 }),
    // Among those with the same parent.
    position: positionKey("position").notNull(),
    // The page it is under, in a Pages area. Null at the top and on a board.
    parentId: bigint("parentId", { mode: "number" }).references(
      (): AnyPgColumn => boardTabs.id,
      { onDelete: "set null" },
    ),
    // Whether visitors of a public board see the page too.
    isPublic: boolean("isPublic").notNull().default(false),
    // The tab a board opens on. Board, when none of its tabs is.
    isDefault: boolean("isDefault").notNull().default(false),
    // Whether a page keeps to a readable width instead of filling the screen.
    isNarrow: boolean("isNarrow").notNull().default(false),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("board_tab_board_position_idx").on(table.boardId, table.position),
    index("board_tab_parent_idx").on(table.parentId),
    uniqueIndex("board_tab_one_of_each_view")
      .on(table.boardId, table.type)
      .where(sql`${table.type} <> 'page'`),
  ],
).enableRLS();

/** One row per saved version of a page's markdown. The newest is the page. */
export const pageVersions = pgTable(
  "page_version",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    tabId: bigint("tabId", { mode: "number" })
      .notNull()
      .references(() => boardTabs.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    // Set when it was an agent that saved it, for the person in createdBy.
    agentConnectionId: bigint("agentConnectionId", { mode: "number" })
      .references(() => agentConnections.id, { onDelete: "set null" })
      .$defaultFn(() => currentAgent()?.connectionId ?? sql`null`),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    // Later than createdAt when someone kept writing.
    savedAt: timestamp("savedAt").defaultNow().notNull(),
  },
  (table) => [index("page_version_tab_idx").on(table.tabId, table.id)],
).enableRLS();

export const pageComments = pgTable(
  "page_comment",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    tabId: bigint("tabId", { mode: "number" })
      .notNull()
      .references(() => boardTabs.id, { onDelete: "cascade" }),
    comment: text("comment").notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    // Set when an agent wrote it, for the person in createdBy.
    agentConnectionId: bigint("agentConnectionId", { mode: "number" })
      .references(() => agentConnections.id, { onDelete: "set null" })
      .$defaultFn(() => currentAgent()?.connectionId ?? sql`null`),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("page_comment_tab_idx").on(table.tabId, table.id)],
).enableRLS();

/** A file someone added to a page. What is in it is in the file store. */
export const pageAttachments = pgTable(
  "page_attachment",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    tabId: bigint("tabId", { mode: "number" })
      .notNull()
      .references(() => boardTabs.id, { onDelete: "cascade" }),
    originalFilename: varchar("originalFilename", { length: 255 }).notNull(),
    contentType: varchar("contentType", { length: 100 }).notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    s3Key: varchar("s3Key", { length: 500 }).notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    // Set when an agent added it, for the person in createdBy.
    agentConnectionId: bigint("agentConnectionId", { mode: "number" })
      .references(() => agentConnections.id, { onDelete: "set null" })
      .$defaultFn(() => currentAgent()?.connectionId ?? sql`null`),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("page_attachment_tab_idx").on(table.tabId, table.id)],
).enableRLS();

/**
 * What an agent wrote on a page for other agents, apart from the page's text.
 * Each has one note there at most. Saving it again adds a row and sets deletedAt
 * on the one before.
 */
export const pageAgentNotes = pgTable(
  "page_agent_note",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    tabId: bigint("tabId", { mode: "number" })
      .notNull()
      .references(() => boardTabs.id, { onDelete: "cascade" }),
    // Whose note it is, whichever of its tools wrote it.
    agentId: bigint("agentId", { mode: "number" }).references(() => agents.id, {
      onDelete: "set null",
    }),
    agentConnectionId: bigint("agentConnectionId", {
      mode: "number",
    }).references(() => agentConnections.id, { onDelete: "set null" }),
    content: text("content").notNull(),
    // The person it works for.
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("page_agent_note_tab_idx").on(table.tabId, table.id),
    uniqueIndex("page_agent_note_one_for_each_agent")
      .on(table.tabId, table.agentId)
      .where(sql`${table.deletedAt} is null`),
  ],
).enableRLS();

export const boardTabsRelations = relations(boardTabs, ({ one, many }) => ({
  board: one(boards, {
    fields: [boardTabs.boardId],
    references: [boards.id],
    relationName: "boardTabBoard",
  }),
  deletedBy: one(users, {
    fields: [boardTabs.deletedBy],
    references: [users.id],
    relationName: "boardTabDeletedByUser",
  }),
  versions: many(pageVersions),
  comments: many(pageComments),
  attachments: many(pageAttachments),
  agentNotes: many(pageAgentNotes),
  questions: many(pageQuestions),
  file: one(githubFiles),
}));

export const pageCommentsRelations = relations(pageComments, ({ one }) => ({
  tab: one(boardTabs, {
    fields: [pageComments.tabId],
    references: [boardTabs.id],
  }),
  author: one(users, {
    fields: [pageComments.createdBy],
    references: [users.id],
    relationName: "pageCommentAuthor",
  }),
  agentConnection: one(agentConnections, {
    fields: [pageComments.agentConnectionId],
    references: [agentConnections.id],
  }),
}));

export const pageAttachmentsRelations = relations(
  pageAttachments,
  ({ one }) => ({
    tab: one(boardTabs, {
      fields: [pageAttachments.tabId],
      references: [boardTabs.id],
    }),
    author: one(users, {
      fields: [pageAttachments.createdBy],
      references: [users.id],
      relationName: "pageAttachmentAuthor",
    }),
    agentConnection: one(agentConnections, {
      fields: [pageAttachments.agentConnectionId],
      references: [agentConnections.id],
    }),
  }),
);

export const pageAgentNotesRelations = relations(pageAgentNotes, ({ one }) => ({
  tab: one(boardTabs, {
    fields: [pageAgentNotes.tabId],
    references: [boardTabs.id],
  }),
  author: one(users, {
    fields: [pageAgentNotes.createdBy],
    references: [users.id],
    relationName: "pageAgentNoteAuthor",
  }),
  agentConnection: one(agentConnections, {
    fields: [pageAgentNotes.agentConnectionId],
    references: [agentConnections.id],
  }),
}));

export const pageVersionsRelations = relations(pageVersions, ({ one }) => ({
  tab: one(boardTabs, {
    fields: [pageVersions.tabId],
    references: [boardTabs.id],
  }),
  author: one(users, {
    fields: [pageVersions.createdBy],
    references: [users.id],
    relationName: "pageVersionAuthor",
  }),
  agentConnection: one(agentConnections, {
    fields: [pageVersions.agentConnectionId],
    references: [agentConnections.id],
  }),
}));
