import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";

import type { dbClient } from "@kan/db/client";
import type { Permission, Role } from "@kan/shared";
import { agentActingAs, agentWorkspaceAccess } from "@kan/db/agent-context";
import {
  boards,
  boardTabs,
  cards,
  lists,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import {
  generateUID,
  generateWorkspacePrefix,
  getDefaultPermissions,
} from "@kan/shared";

import { ordinaryBoard } from "./board.repo";
import { activeCard } from "./card.repo";
import * as permissionRepo from "./permission.repo";

const SYSTEM_ROLES: {
  name: Role;
  description: string;
  hierarchyLevel: number;
}[] = [
  {
    name: "admin",
    description: "Full access to all workspace features",
    hierarchyLevel: 100,
  },
  {
    name: "member",
    description: "Standard member with create and edit permissions",
    hierarchyLevel: 50,
  },
  {
    name: "guest",
    description: "View-only access",
    hierarchyLevel: 10,
  },
];

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(workspaces)
    .where(isNull(workspaces.deletedAt));

  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient,
  workspaceInput: {
    publicId?: string;
    name: string;
    slug: string;
    createdBy: string;
    createdByEmail: string;
    description?: string;
    plan?: "free" | "team" | "pro" | "enterprise";
  },
) => {
  const [workspace] = await db
    .insert(workspaces)
    .values({
      publicId: workspaceInput.publicId ?? generateUID(),
      name: workspaceInput.name,
      slug: workspaceInput.slug,
      createdBy: workspaceInput.createdBy,
      ...(workspaceInput.description && {
        description: workspaceInput.description,
      }),
      ...(workspaceInput.plan && { plan: workspaceInput.plan }),
      cardPrefix: generateWorkspacePrefix(workspaceInput.name),
      cardCounter: 0,
    })
    .returning({
      id: workspaces.id,
      publicId: workspaces.publicId,
      name: workspaces.name,
      slug: workspaces.slug,
      description: workspaces.description,
      plan: workspaces.plan,
      cardPrefix: workspaces.cardPrefix,
      showEmailsToMembers: workspaces.showEmailsToMembers,
      weekStartDay: workspaces.weekStartDay,
    });

  if (workspace) {
    let adminRoleId: number | null = null;
    for (const roleData of SYSTEM_ROLES) {
      const role = await permissionRepo.createRole(db, {
        workspaceId: workspace.id,
        name: roleData.name,
        description: roleData.description,
        hierarchyLevel: roleData.hierarchyLevel,
        isSystem: true,
        permissions: [...getDefaultPermissions(roleData.name)] as Permission[],
      });
      if (roleData.name === "admin" && role) {
        adminRoleId = role.id;
      }
    }

    await db.insert(workspaceMembers).values({
      publicId: generateUID(),
      userId: workspaceInput.createdBy,
      email: workspaceInput.createdByEmail,
      workspaceId: workspace.id,
      createdBy: workspaceInput.createdBy,
      role: "admin",
      roleId: adminRoleId,
      status: "active",
    });
  }

  const newWorkspace = { ...workspace };
  delete newWorkspace.id;

  return newWorkspace;
};

export const update = async (
  db: dbClient,
  workspacePublicId: string,
  workspaceInput: {
    name?: string;
    slug?: string;
    plan?: "free" | "team" | "pro" | "enterprise";
    description?: string;
    cardPrefix?: string;
    showEmailsToMembers?: boolean;
    weekStartDay?: number;
  },
) => {
  const [result] = await db
    .update(workspaces)
    .set({
      name: workspaceInput.name,
      slug: workspaceInput.slug,
      plan: workspaceInput.plan,
      description: workspaceInput.description,
      cardPrefix: workspaceInput.cardPrefix,
      showEmailsToMembers: workspaceInput.showEmailsToMembers,
      weekStartDay: workspaceInput.weekStartDay,
    })
    .where(eq(workspaces.publicId, workspacePublicId))
    .returning({
      id: workspaces.id,
      publicId: workspaces.publicId,
      name: workspaces.name,
      slug: workspaces.slug,
      description: workspaces.description,
      plan: workspaces.plan,
      cardPrefix: workspaces.cardPrefix,
      showEmailsToMembers: workspaces.showEmailsToMembers,
      weekStartDay: workspaces.weekStartDay,
    });

  return result;
};

export const getByPublicId = (db: dbClient, workspacePublicId: string) => {
  return db.query.workspaces.findFirst({
    columns: {
      id: true,
      publicId: true,
      name: true,
      plan: true,
      slug: true,
      deletedAt: true,
      createdBy: true,
    },
    where: eq(workspaces.publicId, workspacePublicId),
  });
};

export const getById = (db: dbClient, workspaceId: number) => {
  return db.query.workspaces.findFirst({
    columns: {
      id: true,
      publicId: true,
      name: true,
      plan: true,
      slug: true,
      showEmailsToMembers: true,
      cardPrefix: true,
    },
    where: eq(workspaces.id, workspaceId),
  });
};

export const getByPublicIdWithMembers = (
  db: dbClient,
  workspacePublicId: string,
) => {
  return db.query.workspaces.findFirst({
    columns: {
      id: true,
      publicId: true,
      name: true,
      slug: true,
      showEmailsToMembers: true,
      weekStartDay: true,
      createdBy: true,
    },
    with: {
      members: {
        columns: {
          id: true,
          publicId: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
        },
        where: isNull(workspaceMembers.deletedAt),
        orderBy: (member, { desc }) => [
          desc(sql`CASE WHEN ${member.role} = 'admin' THEN 1 ELSE 0 END`),
          desc(member.createdAt),
        ],
        with: {
          user: {
            columns: {
              id: true,
              name: true,
              email: true,
              image: true,
            },
          },
        },
      },
      subscriptions: {
        columns: {
          id: true,
          plan: true,
          status: true,
          seats: true,
          unlimitedSeats: true,
          partnerTier: true,
          periodStart: true,
          periodEnd: true,
        },
      },
    },
    where: and(
      eq(workspaces.publicId, workspacePublicId),
      isNull(workspaces.deletedAt),
    ),
  });
};

export const getBySlugWithBoards = (db: dbClient, workspaceSlug: string) => {
  return db.query.workspaces.findFirst({
    columns: {
      id: true,
      publicId: true,
      name: true,
      description: true,
      slug: true,
    },
    with: {
      boards: {
        columns: {
          publicId: true,
          slug: true,
          name: true,
        },
        where: and(
          isNull(boards.deletedAt),
          eq(boards.visibility, "public"),
          eq(boards.isArchived, false),
        ),
        orderBy: [asc(boards.name)],
      },
    },
    where: and(
      eq(workspaces.slug, workspaceSlug),
      isNull(workspaces.deletedAt),
    ),
  });
};

export const getAllByUserId = async (db: dbClient, userId: string) => {
  const result = await db.query.workspaceMembers.findMany({
    columns: {
      role: true,
    },
    with: {
      workspace: {
        columns: {
          id: true,
          publicId: true,
          name: true,
          description: true,
          slug: true,
          plan: true,
          weekStartDay: true,
          cardPrefix: true,
          deletedAt: true,
        },
      },
    },
    where: and(
      eq(workspaceMembers.userId, userId),
      eq(workspaceMembers.status, "active"),
      isNull(workspaceMembers.deletedAt),
    ),
  });

  // Fork addition: an agent never learns of a workspace it can't reach.
  const agent = agentActingAs(userId);

  // Filtered here: drizzle can't filter a one-relation (drizzle-orm#2903).
  return result
    .filter(
      ({ workspace }) =>
        !workspace.deletedAt &&
        (!agent || agentWorkspaceAccess(agent, workspace.id) !== "none"),
    )
    .map(
      ({
        workspace: { deletedAt: _deletedAt, id: _id, ...workspace },
        ...member
      }) => ({
        ...member,
        workspace,
      }),
    );
};

export const getAllOwnedByUserId = async (db: dbClient, userId: string) => {
  return await db.query.workspaces.findMany({
    columns: {
      publicId: true,
      plan: true,
    },
    where: and(eq(workspaces.createdBy, userId), isNull(workspaces.deletedAt)),
  });
};

export const getMemberByPublicId = (
  db: dbClient,
  memberPublicId: string,
  workspaceId: number,
) => {
  return db.query.workspaceMembers.findFirst({
    columns: {
      id: true,
      role: true,
      status: true,
    },
    where: and(
      eq(workspaceMembers.publicId, memberPublicId),
      eq(workspaceMembers.workspaceId, workspaceId),
      isNull(workspaceMembers.deletedAt),
    ),
  });
};

export const getAllMembersByPublicIds = (
  db: dbClient,
  memberPublicIds: string[],
  workspaceId: number,
) => {
  return db.query.workspaceMembers.findMany({
    columns: {
      id: true,
      publicId: true,
      role: true,
      status: true,
    },
    where: and(
      inArray(workspaceMembers.publicId, memberPublicIds),
      eq(workspaceMembers.workspaceId, workspaceId),
      isNull(workspaceMembers.deletedAt),
    ),
  });
};

export const hardDelete = (db: dbClient, workspacePublicId: string) => {
  return db
    .delete(workspaces)
    .where(eq(workspaces.publicId, workspacePublicId));
};

export const isWorkspaceSlugAvailable = async (
  db: dbClient,
  workspaceSlug: string,
  excludeWorkspaceId?: number,
) => {
  const result = await db.query.workspaces.findFirst({
    columns: {
      id: true,
    },
    where: and(
      isNull(workspaces.deletedAt),
      excludeWorkspaceId ? ne(workspaces.id, excludeWorkspaceId) : undefined,
      // A workspace's publicId is reserved as its fallback slug, so no other
      // workspace may claim it as a custom slug.
      or(
        eq(workspaces.slug, workspaceSlug),
        eq(workspaces.publicId, workspaceSlug),
      ),
    ),
  });

  return result === undefined;
};

export const isUserInWorkspace = async (
  db: dbClient,
  userId: string,
  workspaceId: number,
  role?: "admin" | "member",
) => {
  const result = await db.query.workspaceMembers.findFirst({
    columns: {
      id: true,
    },
    where: and(
      eq(workspaceMembers.userId, userId),
      eq(workspaceMembers.workspaceId, workspaceId),
      eq(workspaceMembers.status, "active"),
      isNull(workspaceMembers.deletedAt),
      role ? eq(workspaceMembers.role, role) : undefined,
    ),
  });

  return result?.id !== undefined;
};

const parseTicketId = (
  query: string,
): { prefix: string; number: number } | null => {
  const match = /^([A-Za-z0-9]{1,10})-(\d{1,9})$/.exec(query);
  const [, prefix, number] = match ?? [];
  if (!prefix || !number) return null;
  return { prefix: prefix.toUpperCase(), number: parseInt(number, 10) };
};

export type SearchResultType = "board" | "card" | "page";

export const searchBoardsAndCards = async (
  db: dbClient,
  workspaceId: number,
  query: string,
  args: {
    limit: number;
    offset: number;
    type?: SearchResultType;
    // Undefined for workspace admins; otherwise the user's board memberships,
    // matching the scoping in boardRepo.getAllByWorkspaceId.
    memberBoardIds?: number[];
    // Fork addition: set when an agent may only open these boards.
    agentBoardIds?: number[];
    // Fork addition: whose own For you pages to look through. Those of others
    // stay out of it, also for the admins who may open them.
    userId: string;
  },
) => {
  const text = query.trim();
  if (!text) return [];
  const boardAccess = and(
    args.memberBoardIds
      ? or(eq(boards.type, "template"), inArray(boards.id, args.memberBoardIds))
      : undefined,
    args.agentBoardIds ? inArray(boards.id, args.agentBoardIds) : undefined,
  );
  const ticketId = parseTicketId(text);
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const tsq = words.length
    ? sql`to_tsquery('simple', ${words.map((word) => `${word}:*`).join(" & ")})`
    : undefined;
  const wordMatch = (vector: SQL) =>
    tsq ? sql`${vector} @@ ${tsq}` : sql`false`;
  const titleWords = (title: AnyPgColumn) =>
    wordMatch(sql`to_tsvector('simple', ${title})`);

  // Lower tiers first: title word or prefix, title substring, description, typo.
  const tier = (title: AnyPgColumn, vector?: AnyPgColumn | SQL) => sql<number>`
    case when ${titleWords(title)} then 0
         when ${title} ilike ${like} then 1
         when ${vector ? wordMatch(sql`${vector}`) : sql`false`} then 2
         else 3 end`;
  const score = (title: AnyPgColumn, vector?: AnyPgColumn | SQL) =>
    sql<number>`${vector && tsq ? sql`ts_rank(${vector}, ${tsq})` : sql`0`} + word_similarity(${text}, ${title})`;

  const has = (type: SearchResultType) =>
    !args.type || args.type === type ? undefined : sql`false`;
  // A ticket ID is looked up, not searched for.
  const noTicket = ticketId ? sql`false` : undefined;

  const boardQuery = db
    .select({
      type: sql<SearchResultType>`'board'`.as("type"),
      publicId: boards.publicId,
      title: boards.name,
      slug: sql<string | null>`${boards.slug}`.as("slug"),
      boardPublicId: sql<string | null>`null::varchar`.as("boardPublicId"),
      boardName: sql<string | null>`null::varchar`.as("boardName"),
      listName: sql<string | null>`null::varchar`.as("listName"),
      cardNumber: sql<number | null>`null::integer`.as("cardNumber"),
      updatedAt: boards.updatedAt,
      createdAt: boards.createdAt,
      isInPages: sql<boolean>`false`.as("isInPages"),
      tier: tier(boards.name).as("tier"),
      score: score(boards.name).as("score"),
    })
    .from(boards)
    .where(
      and(
        has("board"),
        noTicket,
        ordinaryBoard,
        eq(boards.workspaceId, workspaceId),
        isNull(boards.deletedAt),
        boardAccess,
        or(
          titleWords(boards.name),
          ilike(boards.name, like),
          sql`${text} <% ${boards.name}`,
        ),
      ),
    );

  const cardQuery = db
    .select({
      type: sql<SearchResultType>`'card'`.as("type"),
      publicId: cards.publicId,
      title: cards.title,
      slug: sql<string | null>`null::varchar`.as("slug"),
      boardPublicId: sql<string | null>`${boards.publicId}`.as("boardPublicId"),
      boardName: sql<string | null>`${boards.name}`.as("boardName"),
      listName: sql<string | null>`${lists.name}`.as("listName"),
      cardNumber: cards.cardNumber,
      updatedAt: cards.updatedAt,
      createdAt: cards.createdAt,
      isInPages: sql<boolean>`false`.as("isInPages"),
      tier: (ticketId
        ? sql<number>`0`
        : tier(cards.title, cards.searchVector)
      ).as("tier"),
      score: score(cards.title, cards.searchVector).as("score"),
    })
    .from(cards)
    .innerJoin(lists, eq(cards.listId, lists.id))
    .innerJoin(boards, eq(lists.boardId, boards.id))
    .innerJoin(workspaces, eq(boards.workspaceId, workspaces.id))
    .where(
      and(
        has("card"),
        eq(boards.workspaceId, workspaceId),
        activeCard,
        isNull(lists.deletedAt),
        isNull(boards.deletedAt),
        boardAccess,
        ticketId
          ? and(
              eq(cards.cardNumber, ticketId.number),
              ilike(workspaces.cardPrefix, ticketId.prefix),
            )
          : or(
              wordMatch(sql`${cards.searchVector}`),
              ilike(cards.title, like),
              sql`${text} <% ${cards.title}`,
            ),
      ),
    );

  // Fork addition: a page's name and the words on it.
  const pageVector = sql`to_tsvector('simple', coalesce((select pv."content" from "page_version" pv where pv."tabId" = ${boardTabs.id} order by pv."id" desc limit 1), ''))`;
  const pageName = boardTabs.name;
  const pageQuery = db
    .select({
      type: sql<SearchResultType>`'page'`.as("type"),
      publicId: boardTabs.publicId,
      title: sql<string>`${pageName}`,
      slug: sql<string | null>`null::varchar`.as("slug"),
      boardPublicId: sql<string | null>`${boards.publicId}`.as("boardPublicId"),
      boardName: sql<string | null>`${boards.name}`.as("boardName"),
      listName: sql<string | null>`null::varchar`.as("listName"),
      cardNumber: sql<number | null>`null::integer`.as("cardNumber"),
      updatedAt: sql<Date | null>`null::timestamp`.as("updatedAt"),
      createdAt: boardTabs.createdAt,
      isInPages: sql<boolean>`${boards.isPagesArea}`.as("isInPages"),
      tier: tier(pageName, pageVector).as("tier"),
      score: score(pageName, pageVector).as("score"),
    })
    .from(boardTabs)
    .innerJoin(boards, eq(boardTabs.boardId, boards.id))
    .where(
      and(
        has("page"),
        noTicket,
        eq(boards.workspaceId, workspaceId),
        eq(boardTabs.type, "page"),
        isNull(boardTabs.deletedAt),
        isNull(boards.deletedAt),
        or(isNull(boards.forYouUserId), eq(boards.forYouUserId, args.userId)),
        boardAccess,
        or(
          wordMatch(pageVector),
          titleWords(pageName),
          ilike(pageName, like),
          sql`${text} <% ${pageName}`,
        ),
      ),
    );

  return unionAll(boardQuery, cardQuery, pageQuery)
    .orderBy(
      sql`"tier"`,
      sql`"score" desc`,
      sql`"createdAt" desc`,
      sql`"publicId"`,
    )
    .limit(args.limit)
    .offset(args.offset);
};
