// Fork addition: files on GitHub, shown on boards and cards.
import { relations } from "drizzle-orm";
import {
  bigint,
  bigserial,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { boardTabs } from "./boardTabs";
import { cards } from "./cards";
import { users } from "./users";
import { workspaces } from "./workspaces";

/** A GitHub account whose repositories a workspace may show files from. */
export const githubConnections = pgTable(
  "github_connection",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    workspaceId: bigint("workspaceId", { mode: "number" })
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    // GitHub's own ID for the app being installed on that account.
    installationId: bigint("installationId", { mode: "number" }).notNull(),
    account: varchar("account", { length: 255 }).notNull(),
    // GitHub's IDs of the repositories the person who connected it can open.
    // The app may have been given more than them by someone else.
    repositoryIds: jsonb("repositoryIds").$type<number[]>().notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [
    uniqueIndex("github_connection_workspace_installation_idx").on(
      table.workspaceId,
      table.installationId,
    ),
  ],
).enableRLS();

/**
 * The GitHub accounts someone showed to be theirs by signing in, to tell which
 * repositories they can open. People can have several.
 */
export const githubUsers = pgTable(
  "github_user",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // GitHub's own ID, which stays when the account is renamed.
    githubId: bigint("githubId", { mode: "number" }).notNull(),
    login: varchar("login", { length: 255 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("github_user_user_github_idx").on(table.userId, table.githubId),
  ],
).enableRLS();

/**
 * Where a file is, never what is in it: that is read from GitHub each time.
 * One on a board is a page whose text is the file, and shares its public ID.
 */
export const githubFiles = pgTable(
  "github_file",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    // Either of these two.
    tabId: bigint("tabId", { mode: "number" })
      .unique()
      .references(() => boardTabs.id, { onDelete: "cascade" }),
    cardId: bigint("cardId", { mode: "number" }).references(() => cards.id, {
      onDelete: "cascade",
    }),
    connectionId: bigint("connectionId", { mode: "number" })
      .notNull()
      .references(() => githubConnections.id, { onDelete: "cascade" }),
    // GitHub's ID, which stays when the repository is renamed.
    repositoryId: bigint("repositoryId", { mode: "number" }).notNull(),
    // Its name when the file was added, for when GitHub can't be asked.
    repository: varchar("repository", { length: 255 }).notNull(),
    // Null for the repository's default branch, whichever that is.
    branch: varchar("branch", { length: 255 }),
    path: text("path").notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [index("github_file_card_idx").on(table.cardId)],
).enableRLS();

export const githubFilesRelations = relations(githubFiles, ({ one }) => ({
  tab: one(boardTabs, {
    fields: [githubFiles.tabId],
    references: [boardTabs.id],
  }),
  card: one(cards, {
    fields: [githubFiles.cardId],
    references: [cards.id],
  }),
  connection: one(githubConnections, {
    fields: [githubFiles.connectionId],
    references: [githubConnections.id],
  }),
}));
