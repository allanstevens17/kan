// Fork addition: questions on a page, for people to answer.
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import type {
  QuestionAnswer,
  QuestionEventType,
  QuestionInput,
  QuestionKind,
  QuestionOption,
  QuestionStatus,
  SendBackReason,
} from "@kan/shared/questions";

import { currentAgent } from "../agent-context";
import { agentConnections } from "./agents";
import { boardTabs } from "./boardTabs";
import { users } from "./users";

/**
 * A question stands on a page as a block with its public ID. What it asks and
 * what came of it is here, so answering never touches the page's text.
 */
export const pageQuestions = pgTable(
  "page_question",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    tabId: bigint("tabId", { mode: "number" })
      .notNull()
      .references(() => boardTabs.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).$type<QuestionKind>().notNull(),
    title: text("title").notNull(),
    // Why it is asked, or why the suggestion is a good one.
    reason: text("reason").notNull().default(""),
    // What happens once it is answered.
    next: text("next").notNull().default(""),
    // What can't go on without it.
    waiting: text("waiting").notNull().default(""),
    // What is up for approval, word for word.
    content: text("content").notNull().default(""),
    options: jsonb("options").$type<QuestionOption[]>().notNull().default([]),
    isMultiple: boolean("isMultiple").notNull().default(false),
    input: varchar("input", { length: 16 })
      .$type<QuestionInput>()
      .notNull()
      .default("text"),
    dueDate: date("dueDate", { mode: "string" }),
    // Goes up with every change. An answer counts for the one it was given to.
    revision: integer("revision").notNull().default(1),
    status: varchar("status", { length: 16 })
      .$type<QuestionStatus>()
      .notNull()
      .default("open"),
    // Whether the agent that asked has yet to take in what people said.
    hasNews: boolean("hasNews").notNull().default(false),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    // Set when an agent asks, for the person in createdBy.
    agentConnectionId: bigint("agentConnectionId", { mode: "number" })
      .references(() => agentConnections.id, { onDelete: "set null" })
      .$defaultFn(() => currentAgent()?.connectionId ?? sql`null`),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (table) => [
    index("page_question_tab_idx").on(table.tabId),
    index("page_question_agent_idx").on(table.agentConnectionId),
  ],
).enableRLS();

/** Who may answer. The first answer settles it for all of them. */
export const pageQuestionPeople = pgTable(
  "page_question_person",
  {
    questionId: bigint("questionId", { mode: "number" })
      .notNull()
      .references(() => pageQuestions.id, { onDelete: "cascade" }),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Put away by them until that day.
    laterUntil: date("laterUntil", { mode: "string" }),
  },
  (table) => [
    primaryKey({ columns: [table.questionId, table.userId] }),
    index("page_question_person_user_idx").on(table.userId),
  ],
).enableRLS();

/** Everything that happened to a question, in order. Never changed. */
export const pageQuestionEvents = pgTable(
  "page_question_event",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    questionId: bigint("questionId", { mode: "number" })
      .notNull()
      .references(() => pageQuestions.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 16 }).$type<QuestionEventType>().notNull(),
    // The one it is about.
    revision: integer("revision").notNull(),
    text: text("text").notNull().default(""),
    data: jsonb("data")
      .$type<{
        answer?: QuestionAnswer;
        reason?: SendBackReason;
        /** Who got it, by name as it was then. */
        passedTo?: string[];
        /** What was asked before it was changed, or what was approved. */
        asked?: { title: string; content: string; options: string[] };
      }>()
      .notNull()
      .default({}),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    agentConnectionId: bigint("agentConnectionId", { mode: "number" })
      .references(() => agentConnections.id, { onDelete: "set null" })
      .$defaultFn(() => currentAgent()?.connectionId ?? sql`null`),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [
    index("page_question_event_question_idx").on(table.questionId, table.id),
  ],
).enableRLS();

export const pageQuestionsRelations = relations(
  pageQuestions,
  ({ one, many }) => ({
    tab: one(boardTabs, {
      fields: [pageQuestions.tabId],
      references: [boardTabs.id],
    }),
    author: one(users, {
      fields: [pageQuestions.createdBy],
      references: [users.id],
      relationName: "pageQuestionAuthor",
    }),
    agentConnection: one(agentConnections, {
      fields: [pageQuestions.agentConnectionId],
      references: [agentConnections.id],
    }),
    people: many(pageQuestionPeople),
    events: many(pageQuestionEvents),
  }),
);

export const pageQuestionPeopleRelations = relations(
  pageQuestionPeople,
  ({ one }) => ({
    question: one(pageQuestions, {
      fields: [pageQuestionPeople.questionId],
      references: [pageQuestions.id],
    }),
    user: one(users, {
      fields: [pageQuestionPeople.userId],
      references: [users.id],
      relationName: "pageQuestionPerson",
    }),
  }),
);

export const pageQuestionEventsRelations = relations(
  pageQuestionEvents,
  ({ one }) => ({
    question: one(pageQuestions, {
      fields: [pageQuestionEvents.questionId],
      references: [pageQuestions.id],
    }),
    author: one(users, {
      fields: [pageQuestionEvents.createdBy],
      references: [users.id],
      relationName: "pageQuestionEventAuthor",
    }),
    agentConnection: one(agentConnections, {
      fields: [pageQuestionEvents.agentConnectionId],
      references: [agentConnections.id],
    }),
  }),
);
