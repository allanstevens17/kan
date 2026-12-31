// Fork addition: agents, what they may reach, and the tools connected to them.
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";

import type { AgentWorkspaceAccess, CurrentAgent } from "@kan/db/agent-context";
import type { dbClient } from "@kan/db/client";
import type { AgentTool } from "@kan/db/schema";
import {
  agentBoards,
  agentConnections,
  agents,
  agentWorkspaces,
  apikey,
  boardMembers,
  boards,
  cardActivities,
  cards,
  cardToAgents,
  checklistItems,
  checklists,
  lists,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

export interface AgentSettings {
  name: string | null;
  otherWorkspaces: "all" | "none";
  canDelete: boolean;
  canManagePeople: boolean;
  canManageSettings: boolean;
  othersCanAssign: boolean;
  workspaces: { workspaceId: number; access: AgentWorkspaceAccess }[];
  boardIds: number[];
}

/** Everything a request made with this key needs to know about its agent. */
export const getByApiKeyId = async (
  db: dbClient,
  apiKeyId: number,
): Promise<{ agent: CurrentAgent; paused: boolean } | undefined> => {
  const connection = await db.query.agentConnections.findFirst({
    where: and(
      eq(agentConnections.apiKeyId, apiKeyId),
      isNull(agentConnections.deletedAt),
    ),
    with: { agent: { with: { workspaces: true, boards: true } } },
  });
  if (!connection || connection.agent.deletedAt) return undefined;

  const { agent } = connection;
  return {
    paused: !!agent.pausedAt,
    agent: {
      userId: agent.userId,
      agentId: agent.id,
      connectionId: connection.id,
      name: agent.name,
      tool: connection.tool,
      otherWorkspaces: agent.otherWorkspaces,
      workspaces: new Map(
        agent.workspaces.map(({ workspaceId, access }) => [
          workspaceId,
          access,
        ]),
      ),
      boardIds: new Set(agent.boards.map(({ boardId }) => boardId)),
      canDelete: agent.canDelete,
      canManagePeople: agent.canManagePeople,
      canManageSettings: agent.canManageSettings,
    },
  };
};

export const getAllByUserId = (db: dbClient, userId: string) =>
  db.query.agents.findMany({
    where: and(eq(agents.userId, userId), isNull(agents.deletedAt)),
    orderBy: [asc(agents.id)],
    with: {
      workspaces: {
        with: {
          workspace: {
            columns: { id: true, publicId: true, deletedAt: true },
          },
        },
      },
      boards: {
        with: {
          board: {
            columns: { publicId: true, workspaceId: true, deletedAt: true },
          },
        },
      },
      connections: {
        where: isNull(agentConnections.deletedAt),
        orderBy: [asc(agentConnections.id)],
        with: { apiKey: { columns: { lastRequest: true } } },
      },
    },
  });

/** Only ever finds the user's own agent. */
export const getByPublicId = (db: dbClient, userId: string, publicId: string) =>
  db.query.agents.findFirst({
    columns: { id: true, publicId: true, name: true, image: true },
    where: and(
      eq(agents.publicId, publicId),
      eq(agents.userId, userId),
      isNull(agents.deletedAt),
    ),
  });

type Tx = Parameters<Parameters<dbClient["transaction"]>[0]>[0];

const replaceReach = async (
  tx: Tx,
  agentId: number,
  input: Pick<AgentSettings, "workspaces" | "boardIds">,
) => {
  // What was set for a workspace the owner has left stays: the form can't show
  // it, and a private one must not open up if they are invited back.
  const ownWorkspaceIds = tx
    .select({ id: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .innerJoin(agents, eq(agents.userId, workspaceMembers.userId))
    .where(
      and(
        eq(agents.id, agentId),
        eq(workspaceMembers.status, "active"),
        isNull(workspaceMembers.deletedAt),
      ),
    );
  await tx
    .delete(agentWorkspaces)
    .where(
      and(
        eq(agentWorkspaces.agentId, agentId),
        inArray(agentWorkspaces.workspaceId, ownWorkspaceIds),
      ),
    );
  await tx
    .delete(agentBoards)
    .where(
      and(
        eq(agentBoards.agentId, agentId),
        inArray(
          agentBoards.boardId,
          tx
            .select({ id: boards.id })
            .from(boards)
            .where(inArray(boards.workspaceId, ownWorkspaceIds)),
        ),
      ),
    );
  if (input.workspaces.length)
    await tx
      .insert(agentWorkspaces)
      .values(input.workspaces.map((row) => ({ agentId, ...row })));
  if (input.boardIds.length)
    await tx
      .insert(agentBoards)
      .values(input.boardIds.map((boardId) => ({ agentId, boardId })));
};

export const create = (db: dbClient, userId: string, input: AgentSettings) =>
  db.transaction(async (tx) => {
    const { workspaces, boardIds, ...settings } = input;
    const [agent] = await tx
      .insert(agents)
      .values({ publicId: generateUID(), userId, ...settings })
      .returning({ id: agents.id, publicId: agents.publicId });
    if (!agent) throw new Error("Unable to create agent");
    await replaceReach(tx, agent.id, { workspaces, boardIds });
    return agent;
  });

export const update = (db: dbClient, agentId: number, input: AgentSettings) =>
  db.transaction(async (tx) => {
    const { workspaces, boardIds, ...settings } = input;
    await tx
      .update(agents)
      .set({ ...settings, updatedAt: new Date() })
      .where(eq(agents.id, agentId));
    await replaceReach(tx, agentId, { workspaces, boardIds });
  });

export const setPaused = async (
  db: dbClient,
  agentId: number,
  paused: boolean,
) => {
  await db
    .update(agents)
    .set({ pausedAt: paused ? new Date() : null, updatedAt: new Date() })
    .where(eq(agents.id, agentId));
};

export const setImage = async (
  db: dbClient,
  agentId: number,
  image: string | null,
) => {
  await db
    .update(agents)
    .set({ image, updatedAt: new Date() })
    .where(eq(agents.id, agentId));
};

// The rows stay, so that what the agent did keeps its name. The keys go.
const disconnect = async (tx: Tx, connectionIds: number[]) => {
  if (!connectionIds.length) return;
  const rows = await tx
    .select({ apiKeyId: agentConnections.apiKeyId })
    .from(agentConnections)
    .where(inArray(agentConnections.id, connectionIds));
  await tx
    .update(agentConnections)
    .set({ deletedAt: new Date(), setupCodeHash: null, setupExpiresAt: null })
    .where(inArray(agentConnections.id, connectionIds));
  const keyIds = rows.flatMap(({ apiKeyId }) => apiKeyId ?? []);
  if (keyIds.length) await tx.delete(apikey).where(inArray(apikey.id, keyIds));
};

export const softDelete = (db: dbClient, agentId: number) =>
  db.transaction(async (tx) => {
    await tx
      .update(agents)
      .set({ deletedAt: new Date() })
      .where(eq(agents.id, agentId));
    const rows = await tx
      .select({ id: agentConnections.id })
      .from(agentConnections)
      .where(eq(agentConnections.agentId, agentId));
    await disconnect(
      tx,
      rows.map(({ id }) => id),
    );
  });

export const removeConnection = (db: dbClient, connectionId: number) =>
  db.transaction((tx) => disconnect(tx, [connectionId]));

export const getProfiles = async (db: dbClient, userId: string) => {
  const rows = await db
    .select({ profile: agentConnections.profile })
    .from(agentConnections)
    .innerJoin(agents, eq(agents.id, agentConnections.agentId))
    .where(and(eq(agents.userId, userId), isNull(agentConnections.deletedAt)));
  return rows.map(({ profile }) => profile);
};

export const addConnection = async (
  db: dbClient,
  input: { agentId: number; tool: AgentTool; profile: string },
) => {
  const [connection] = await db
    .insert(agentConnections)
    .values({ publicId: generateUID(), ...input })
    .returning({
      id: agentConnections.id,
      profile: agentConnections.profile,
      tool: agentConnections.tool,
    });
  if (!connection) throw new Error("Unable to connect the tool");
  return connection;
};

/** Only ever finds a connection of the user's own agent. */
export const getConnection = async (
  db: dbClient,
  userId: string,
  publicId: string,
) => {
  const [connection] = await db
    .select({
      id: agentConnections.id,
      profile: agentConnections.profile,
      tool: agentConnections.tool,
    })
    .from(agentConnections)
    .innerJoin(agents, eq(agents.id, agentConnections.agentId))
    .where(
      and(
        eq(agentConnections.publicId, publicId),
        eq(agents.userId, userId),
        isNull(agentConnections.deletedAt),
        isNull(agents.deletedAt),
      ),
    );
  return connection;
};

export const setSetupCode = async (
  db: dbClient,
  connectionId: number,
  setupCodeHash: string,
  setupExpiresAt: Date,
) => {
  await db
    .update(agentConnections)
    .set({ setupCodeHash, setupExpiresAt })
    .where(eq(agentConnections.id, connectionId));
};

/** Uses the code up. Two requests with the same code can't both succeed. */
export const claimSetupCode = async (db: dbClient, setupCodeHash: string) => {
  const [claimed] = await db
    .update(agentConnections)
    .set({ setupCodeHash: null, setupExpiresAt: null })
    .where(
      and(
        eq(agentConnections.setupCodeHash, setupCodeHash),
        gt(agentConnections.setupExpiresAt, new Date()),
        isNull(agentConnections.deletedAt),
      ),
    )
    .returning({ id: agentConnections.id });
  if (!claimed) return undefined;

  const connection = await db.query.agentConnections.findFirst({
    where: eq(agentConnections.id, claimed.id),
    with: { agent: { columns: { userId: true, name: true, deletedAt: true } } },
  });
  return connection?.agent.deletedAt ? undefined : connection;
};

/** Gives a connection its new key, and ends the one it had. */
export const setApiKey = (
  db: dbClient,
  connectionId: number,
  apiKeyId: number,
) =>
  db.transaction(async (tx) => {
    const [before] = await tx
      .select({ apiKeyId: agentConnections.apiKeyId })
      .from(agentConnections)
      .where(
        and(
          eq(agentConnections.id, connectionId),
          isNull(agentConnections.deletedAt),
        ),
      )
      .for("update");
    // Disconnected while its key was being made: the key must not outlive it.
    if (!before) {
      await tx.delete(apikey).where(eq(apikey.id, apiKeyId));
      return false;
    }
    await tx
      .update(agentConnections)
      .set({ apiKeyId })
      .where(eq(agentConnections.id, connectionId));
    if (before.apiKeyId)
      await tx.delete(apikey).where(eq(apikey.id, before.apiKeyId));
    return true;
  });

/** The agents that can open a board: its people's, where their limits allow. */
const idsReachingBoard = async (
  db: dbClient,
  board: { id: number; workspaceId: number; type: string },
) => {
  const rows = await db
    .select({
      id: agents.id,
      otherWorkspaces: agents.otherWorkspaces,
      access: agentWorkspaces.access,
      boardId: agentBoards.boardId,
    })
    .from(agents)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, agents.userId),
        eq(workspaceMembers.workspaceId, board.workspaceId),
        eq(workspaceMembers.status, "active"),
        isNull(workspaceMembers.deletedAt),
      ),
    )
    .leftJoin(
      boardMembers,
      and(
        eq(boardMembers.workspaceMemberId, workspaceMembers.id),
        eq(boardMembers.boardId, board.id),
      ),
    )
    .leftJoin(
      agentWorkspaces,
      and(
        eq(agentWorkspaces.agentId, agents.id),
        eq(agentWorkspaces.workspaceId, board.workspaceId),
      ),
    )
    .leftJoin(
      agentBoards,
      and(
        eq(agentBoards.agentId, agents.id),
        eq(agentBoards.boardId, board.id),
      ),
    )
    .where(
      and(
        isNull(agents.deletedAt),
        // Templates are open to the whole workspace.
        board.type === "regular"
          ? or(
              eq(workspaceMembers.role, "admin"),
              eq(boardMembers.boardId, board.id),
            )
          : undefined,
      ),
    );
  return rows
    .filter((row) => {
      const access = row.access ?? row.otherWorkspaces;
      return access === "all" || (access === "boards" && row.boardId !== null);
    })
    .map(({ id }) => id);
};

/**
 * The agents that can open a board, and those assigned to its cards, or to a
 * step on one, whether or not they still can.
 */
export const getForBoard = async (
  db: dbClient,
  board: { id: number; workspaceId: number; type: string },
) => {
  const [reaching, assigned, withSteps] = await Promise.all([
    idsReachingBoard(db, board),
    db
      .select({
        id: cardToAgents.agentId,
        activeCards: sql<number>`count(*) filter (where ${cards.archivedAt} is null)::int`,
      })
      .from(cardToAgents)
      .innerJoin(cards, eq(cards.id, cardToAgents.cardId))
      .innerJoin(lists, eq(lists.id, cards.listId))
      .where(
        and(
          eq(lists.boardId, board.id),
          isNull(lists.deletedAt),
          isNull(cards.deletedAt),
        ),
      )
      .groupBy(cardToAgents.agentId),
    db
      .selectDistinct({ id: checklistItems.agentId })
      .from(checklistItems)
      .innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .innerJoin(cards, eq(cards.id, checklists.cardId))
      .innerJoin(lists, eq(lists.id, cards.listId))
      .where(
        and(
          isNotNull(checklistItems.agentId),
          eq(lists.boardId, board.id),
          isNull(lists.deletedAt),
          isNull(cards.deletedAt),
          isNull(checklists.deletedAt),
          isNull(checklistItems.deletedAt),
        ),
      ),
  ]);
  const canOpen = new Set(reaching);
  const cardsOf = new Map(assigned.map((row) => [row.id, row]));
  const stepOwners = new Set(withSteps.flatMap(({ id }) => id ?? []));
  const ids = [...new Set([...canOpen, ...cardsOf.keys(), ...stepOwners])];
  if (!ids.length) return [];

  const rows = await db.query.agents.findMany({
    columns: {
      id: true,
      publicId: true,
      userId: true,
      name: true,
      image: true,
      othersCanAssign: true,
      pausedAt: true,
      deletedAt: true,
    },
    where: inArray(agents.id, ids),
    orderBy: [asc(agents.id)],
    with: {
      user: { columns: { name: true } },
      connections: {
        columns: { tool: true, deletedAt: true },
        orderBy: [asc(agentConnections.id)],
      },
    },
  });
  return rows.map(({ connections, user, ...agent }) => {
    // One that was removed has none left, but still needs something to go by.
    const present = connections.filter(({ deletedAt }) => !deletedAt);
    return {
      ...agent,
      ownerName: user.name,
      tools: [
        ...new Set(
          (present.length ? present : connections).map(({ tool }) => tool),
        ),
      ],
      canOpen: canOpen.has(agent.id),
      hasCards: cardsOf.has(agent.id) || stepOwners.has(agent.id),
      hasActiveCards: (cardsOf.get(agent.id)?.activeCards ?? 0) > 0,
    };
  });
};

export const getCardAssignments = (db: dbClient, cardId: number) =>
  db
    .select({
      agentId: cardToAgents.agentId,
      publicId: agents.publicId,
      assignedBy: users.name,
    })
    .from(cardToAgents)
    .innerJoin(agents, eq(agents.id, cardToAgents.agentId))
    .leftJoin(users, eq(users.id, cardToAgents.assignedBy))
    .where(eq(cardToAgents.cardId, cardId))
    .orderBy(asc(cardToAgents.createdAt), asc(cardToAgents.agentId));

/** Changes nothing for agents the card already has. */
export const assignToCard = (
  db: dbClient,
  cardId: number,
  agentIds: number[],
  assignedBy: string,
) =>
  db.transaction(async (tx) => {
    if (!agentIds.length) return false;
    const added = await tx
      .insert(cardToAgents)
      .values(agentIds.map((agentId) => ({ cardId, agentId, assignedBy })))
      .onConflictDoNothing()
      .returning({ agentId: cardToAgents.agentId });
    if (!added.length) return false;
    await tx.insert(cardActivities).values(
      added.map(({ agentId }) => ({
        publicId: generateUID(),
        type: "card.updated.member.added" as const,
        cardId,
        assignedAgentId: agentId,
        createdBy: assignedBy,
      })),
    );
    return true;
  });

/** Changes nothing for agents the card doesn't have. */
export const unassignFromCard = (
  db: dbClient,
  cardId: number,
  agentIds: number[],
  removedBy: string,
) =>
  db.transaction(async (tx) => {
    if (!agentIds.length) return false;
    const removed = await tx
      .delete(cardToAgents)
      .where(
        and(
          eq(cardToAgents.cardId, cardId),
          inArray(cardToAgents.agentId, agentIds),
        ),
      )
      .returning({ agentId: cardToAgents.agentId });
    if (!removed.length) return false;
    await tx.insert(cardActivities).values(
      removed.map(({ agentId }) => ({
        publicId: generateUID(),
        type: "card.updated.member.removed" as const,
        cardId,
        assignedAgentId: agentId,
        createdBy: removedBy,
      })),
    );
    return true;
  });

/**
 * What an agent still has to do, newest first: the cards it was given, and those
 * where only a step is its own. Not all may be open to it. Done ones are left
 * out.
 */
export const getAssignedCards = async (db: dbClient, agentId: number) => {
  // On their own, so the few cards are found by ID below. In one query a
  // database without statistics (a new or local one) goes through every card.
  const [assigned, steps] = await Promise.all([
    db
      .select({ cardId: cardToAgents.cardId })
      .from(cardToAgents)
      .where(eq(cardToAgents.agentId, agentId)),
    db
      .select({
        cardId: checklists.cardId,
        publicId: checklistItems.publicId,
        title: checklistItems.title,
        dueDate: checklistItems.dueDate,
      })
      .from(checklistItems)
      .innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(
        and(
          eq(checklistItems.agentId, agentId),
          eq(checklistItems.completed, false),
          isNull(checklistItems.deletedAt),
          isNull(checklists.deletedAt),
        ),
      )
      .orderBy(
        asc(checklists.position),
        asc(checklists.id),
        asc(checklistItems.position),
        asc(checklistItems.id),
      ),
  ]);
  const cardIds = [
    ...new Set([...assigned, ...steps].map(({ cardId }) => cardId)),
  ];
  if (!cardIds.length) return [];

  const found = await db
    .select({
      id: cards.id,
      publicId: cards.publicId,
      title: cards.title,
      cardNumber: cards.cardNumber,
      dueDate: cards.dueDate,
      assignedBy: users.name,
      // Null when only steps on the card are the agent's.
      assignedAt: cardToAgents.createdAt,
      list: { publicId: lists.publicId, name: lists.name },
      board: {
        id: boards.id,
        publicId: boards.publicId,
        name: boards.name,
        type: boards.type,
        workspaceId: boards.workspaceId,
      },
      workspace: {
        publicId: workspaces.publicId,
        name: workspaces.name,
        cardPrefix: workspaces.cardPrefix,
      },
    })
    .from(cards)
    .leftJoin(
      cardToAgents,
      and(eq(cardToAgents.cardId, cards.id), eq(cardToAgents.agentId, agentId)),
    )
    .innerJoin(lists, eq(lists.id, cards.listId))
    .innerJoin(boards, eq(boards.id, lists.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .leftJoin(users, eq(users.id, cardToAgents.assignedBy))
    .where(
      and(
        inArray(cards.id, cardIds),
        isNull(cards.deletedAt),
        isNull(cards.archivedAt),
        isNull(cards.completedAt),
        isNull(lists.deletedAt),
        isNull(boards.deletedAt),
        eq(boards.isArchived, false),
        isNull(workspaces.deletedAt),
      ),
    )
    .orderBy(sql`${cardToAgents.createdAt} desc nulls last`, desc(cards.id));

  return found.map(({ id, ...card }) => ({
    ...card,
    steps: steps
      .filter(({ cardId }) => cardId === id)
      .map(({ cardId: _cardId, ...step }) => step),
  }));
};
