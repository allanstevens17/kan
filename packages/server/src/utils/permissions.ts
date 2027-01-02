import { ForbiddenException, NotFoundException } from "@nestjs/common";

import type { dbClient } from "@kan/db/client";
import type { Permission, Role } from "@kan/shared";
import {
  agentActingAs,
  agentBoardIds,
  agentWorkspaceAccess,
} from "@kan/db/agent-context";
import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { canManageRole, getDefaultPermissions } from "@kan/shared";

const DELETES: readonly Permission[] = [
  "board:delete",
  "list:delete",
  "card:delete",
  "comment:delete",
];
const PEOPLE: readonly Permission[] = [
  "member:invite",
  "member:edit",
  "member:remove",
];
const SETTINGS: readonly Permission[] = [
  "workspace:edit",
  "workspace:manage",
  "workspace:delete",
];

/**
 * Fork addition. Everyone's membership is looked up here. An agent that can't
 * reach a workspace gets the same answer as someone who isn't in it.
 */
async function getMember(db: dbClient, userId: string, workspaceId: number) {
  const agent = agentActingAs(userId);
  if (agent && agentWorkspaceAccess(agent, workspaceId) === "none")
    return undefined;

  return permissionRepo.getMemberWithRole(db, userId, workspaceId);
}

/**
 * Fork addition. True when this request comes from the user's agent and its
 * limits leave the permission out. It counts as denied by name, so having
 * created something, or a wider right, doesn't get around it.
 *
 * With only some of a workspace's boards, it can't touch what is wider than a
 * board either: a webhook, a new member or a new board would reach past them.
 */
function agentIsDenied(
  userId: string,
  workspaceId: number,
  permission: Permission,
): boolean {
  const agent = agentActingAs(userId);
  if (!agent) return false;

  const access = agentWorkspaceAccess(agent, workspaceId);
  if (access === "none") return true;
  if (DELETES.includes(permission)) return !agent.canDelete;
  if (permission === "workspace:delete" && !agent.canDelete) return true;
  if (PEOPLE.includes(permission))
    return !agent.canManagePeople || access === "boards";
  if (SETTINGS.includes(permission))
    return !agent.canManageSettings || access === "boards";
  return permission === "board:create" && access === "boards";
}

/** Fork addition. For what every board shares, such as the board labels. */
export function assertAgentHasWholeWorkspace(
  userId: string,
  workspaceId: number,
): void {
  if (agentBoardIds(userId, workspaceId))
    throw new ForbiddenException("This agent only has some of the boards here");
}

export async function getMemberEffectivePermissions(
  db: dbClient,
  workspaceMemberId: number,
  roleId: number | null,
  roleName: string,
): Promise<Permission[]> {
  let roleDefaults: Set<Permission>;

  if (roleId) {
    const dbPermissions = await permissionRepo.getPermissionsByRoleId(
      db,
      roleId,
    );
    roleDefaults = new Set<Permission>(dbPermissions);
  } else {
    const codeDefaults = getDefaultPermissions(roleName as Role);
    roleDefaults = new Set<Permission>([...codeDefaults]);
  }

  const overrides = await permissionRepo.getMemberPermissionOverrides(
    db,
    workspaceMemberId,
  );

  for (const override of overrides) {
    if (override.granted) {
      roleDefaults.add(override.permission as Permission);
    } else {
      roleDefaults.delete(override.permission as Permission);
    }
  }

  return Array.from(roleDefaults);
}

export async function memberHasPermission(
  db: dbClient,
  workspaceMemberId: number,
  roleId: number | null,
  roleName: string,
  permission: Permission,
): Promise<boolean> {
  let hasRoleDefault: boolean;

  if (roleId) {
    const dbPermissions = await permissionRepo.getPermissionsByRoleId(
      db,
      roleId,
    );
    hasRoleDefault = dbPermissions.includes(permission);
  } else {
    const codeDefaults = getDefaultPermissions(roleName as Role);
    hasRoleDefault = codeDefaults.includes(permission);
  }

  const override = await permissionRepo.getMemberPermissionOverride(
    db,
    workspaceMemberId,
    permission,
  );

  if (override) {
    return override.granted;
  }

  return hasRoleDefault;
}

export async function hasPermission(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
): Promise<boolean> {
  if (agentIsDenied(userId, workspaceId, permission)) return false;

  const member = await getMember(db, userId, workspaceId);

  if (!member) {
    return false;
  }

  return memberHasPermission(
    db,
    member.id,
    member.roleId,
    member.role,
    permission,
  );
}

export async function getUserPermissions(
  db: dbClient,
  userId: string,
  workspaceId: number,
): Promise<{
  permissions: Permission[];
  role: string;
  roleId: number | null;
} | null> {
  const member = await getMember(db, userId, workspaceId);

  if (!member) {
    return null;
  }

  const permissions = await getMemberEffectivePermissions(
    db,
    member.id,
    member.roleId,
    member.role,
  );

  return {
    permissions: permissions.filter(
      (permission) => !agentIsDenied(userId, workspaceId, permission),
    ),
    role: member.role,
    roleId: member.roleId,
  };
}

export async function assertPermission(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
): Promise<void> {
  const hasIt = await hasPermission(db, userId, workspaceId, permission);

  if (!hasIt) {
    throw new ForbiddenException(
      `You do not have permission to perform this action (${permission})`,
    );
  }
}

export async function assertCanManageRole(
  db: dbClient,
  managerUserId: string,
  workspaceId: number,
  targetRoleName: string,
): Promise<void> {
  const managerMember = await getMember(db, managerUserId, workspaceId);

  if (!managerMember) {
    throw new ForbiddenException("You are not a member of this workspace");
  }

  const managerRole = managerMember.role;

  if (!canManageRole(managerRole, targetRoleName as Role)) {
    throw new ForbiddenException(
      `You cannot assign the "${targetRoleName}" role`,
    );
  }
}

export async function assertCanManageMember(
  db: dbClient,
  managerUserId: string,
  workspaceId: number,
  targetMemberId: number,
): Promise<void> {
  const managerMember = await getMember(db, managerUserId, workspaceId);

  if (!managerMember) {
    throw new ForbiddenException("You are not a member of this workspace");
  }

  const targetMember = await memberRepo.getById(db, targetMemberId);

  if (!targetMember) {
    throw new NotFoundException("Target member not found");
  }

  const managerRole = managerMember.role;
  const targetRole = targetMember.role;

  if (!canManageRole(managerRole, targetRole)) {
    throw new ForbiddenException(
      "You cannot manage this member due to role hierarchy",
    );
  }
}

/**
 * Fork change. All admins rank the same, so without this one admin could
 * remove, demote or restrict the person who created the workspace.
 */
export function assertNotOwner(
  workspace: { createdBy: string | null },
  target: { userId: string | null },
  actorUserId: string,
): void {
  if (
    target.userId &&
    target.userId === workspace.createdBy &&
    target.userId !== actorUserId
  )
    throw new ForbiddenException("You can't change the workspace's owner");
}

/**
 * Fork change. Only the owner can delete a workspace while they are still in
 * it. Once they have left, any admin with the right can.
 */
export async function assertCanDeleteWorkspace(
  db: dbClient,
  userId: string,
  workspace: { id: number; createdBy: string | null },
): Promise<void> {
  await assertPermission(db, userId, workspace.id, "workspace:delete");

  if (!workspace.createdBy || workspace.createdBy === userId) return;

  if (await getMember(db, workspace.createdBy, workspace.id))
    throw new ForbiddenException(
      "Only the workspace's owner can delete the workspace",
    );
}

/**
 * Fork change. True when this member has been denied the permission by name
 * (a per-member override), as opposed to their role simply not including it.
 *
 * Upstream lets the creator of a card, comment, list or board delete or edit
 * it whatever their rights say. That is right when a role just lacks the
 * permission, but it leaves no way to give an account "edit and archive, never
 * delete". So a denial made by name for one member wins over the creator rule.
 */
export async function isExplicitlyRevoked(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
): Promise<boolean> {
  if (agentIsDenied(userId, workspaceId, permission)) return true;

  const member = await getMember(db, userId, workspaceId);

  if (!member) return false;

  const override = await permissionRepo.getMemberPermissionOverride(
    db,
    member.id,
    permission,
  );

  return override ? !override.granted : false;
}

/**
 * Fork change. Having created something only counts for someone who is still
 * an active member of the workspace and has not been denied the permission by
 * name. Anyone else gets no rights from having created it.
 */
async function creatorRuleApplies(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
): Promise<boolean> {
  if (agentIsDenied(userId, workspaceId, permission)) return false;

  const member = await getMember(db, userId, workspaceId);

  if (!member) return false;

  const override = await permissionRepo.getMemberPermissionOverride(
    db,
    member.id,
    permission,
  );

  return override ? override.granted : true;
}

/**
 * Fork change. Deleting a list deletes its cards, and deleting a board deletes
 * its lists and cards. So a member who has been denied one of those narrower
 * deletes by name cannot get around it by deleting the container instead.
 */
export async function assertContainedDeletesNotRevoked(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permissions: readonly Permission[],
): Promise<void> {
  for (const permission of permissions) {
    if (await isExplicitlyRevoked(db, userId, workspaceId, permission)) {
      throw new ForbiddenException(
        `You do not have permission to delete this entity (${permission})`,
      );
    }
  }
}

export async function assertCanDelete(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
  createdBy: string | null,
): Promise<void> {
  const hasDeletePermission = await hasPermission(
    db,
    userId,
    workspaceId,
    permission,
  );

  if (hasDeletePermission) {
    return;
  }

  if (
    createdBy &&
    createdBy === userId &&
    (await creatorRuleApplies(db, userId, workspaceId, permission))
  ) {
    return;
  }

  throw new ForbiddenException(
    `You do not have permission to delete this entity (${permission})`,
  );
}

/**
 * Fork change. `board:edit` also covers things that go past editing: deleting
 * labels, publishing a board, moving it to another workspace. A member who has
 * been denied the matching right by name stays unable to do those, so an
 * account can be given "edit boards, never delete or share".
 */
export async function assertNotRevoked(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
): Promise<void> {
  if (await isExplicitlyRevoked(db, userId, workspaceId, permission)) {
    throw new ForbiddenException(
      `You do not have permission to perform this action (${permission})`,
    );
  }
}

export async function assertCanEdit(
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
  createdBy: string | null,
): Promise<void> {
  const hasEditPermission = await hasPermission(
    db,
    userId,
    workspaceId,
    permission,
  );

  if (hasEditPermission) {
    return;
  }

  if (
    createdBy &&
    createdBy === userId &&
    (await creatorRuleApplies(db, userId, workspaceId, permission))
  ) {
    return;
  }

  throw new ForbiddenException(
    `You do not have permission to edit this entity (${permission})`,
  );
}

/**
 * Check if a user holds the workspace-level "admin" role (distinct from
 * board-level admin, and from any custom role/permission overrides).
 */
export async function isWorkspaceAdmin(
  db: dbClient,
  userId: string,
  workspaceId: number,
): Promise<boolean> {
  const member = await getMember(db, userId, workspaceId);

  return member?.role === "admin";
}

/**
 * Check if a user can see a specific board: templates stay open to the
 * whole workspace, as does its Pages area, workspace admins see every board,
 * everyone else must hold an explicit board membership.
 */
export async function hasBoardAccess(
  db: dbClient,
  userId: string,
  board: { id: number; workspaceId: number; type: string },
): Promise<boolean> {
  // Fork addition: comes first, since it also covers templates.
  const onlyBoardIds = agentBoardIds(userId, board.workspaceId);
  if (onlyBoardIds && !onlyBoardIds.includes(board.id)) return false;

  if (board.type !== "regular") return true;

  const member = await getMember(db, userId, board.workspaceId);

  if (!member) return false;
  if (member.role === "admin") return true;

  const membership = await boardMemberRepo.getMembership(db, {
    boardId: board.id,
    userId,
  });

  // Looked up here, so that no caller can forget to say what board it is.
  return !!membership || boardMemberRepo.isOpenToWorkspace(db, board.id);
}

/**
 * Narrow workspace members to the ones who belong on a board's cards
 * (assignees, mentions): workspace admins and board members. Templates stay
 * open to the whole workspace.
 */
export async function filterBoardAssignable<
  T extends { id: number; role: string },
>(
  db: dbClient,
  board: { id: number; type: string },
  members: T[],
): Promise<T[]> {
  if (board.type !== "regular" || !members.length) return members;

  const onBoard = new Set(
    await boardMemberRepo.getWorkspaceMemberIds(db, board.id),
  );

  const assignable = members.filter(
    (member) => member.role === "admin" || onBoard.has(member.id),
  );
  return assignable.length < members.length &&
    (await boardMemberRepo.isOpenToWorkspace(db, board.id))
    ? members
    : assignable;
}

/**
 * Assert a user can see a board - throws NOT_FOUND (rather than FORBIDDEN)
 * since uninvited boards should be invisible, not merely inaccessible.
 *
 * "Public" boards are not open to the whole workspace: public only means
 * "viewable via the public share link" (board.bySlug), so non-members can't
 * see or edit them inside the app either.
 */
export async function assertBoardAccess(
  db: dbClient,
  userId: string,
  board: { id: number; workspaceId: number; type: string },
): Promise<void> {
  const allowed = await hasBoardAccess(db, userId, board);

  if (!allowed) {
    throw new NotFoundException(`Board not found`);
  }
}

export async function assertCanManageBoardMembers(
  db: dbClient,
  userId: string,
  board: { id: number; workspaceId: number },
): Promise<void> {
  const member = await getMember(db, userId, board.workspaceId);

  if (!member) {
    throw new ForbiddenException("You are not a member of this workspace");
  }

  // Fork change: choosing who is on a board is managing people.
  await assertNotRevoked(db, userId, board.workspaceId, "member:edit");

  if (member.role === "admin") return;

  const membership = await boardMemberRepo.getMembership(db, {
    boardId: board.id,
    userId,
  });

  if (membership?.role === "admin") return;

  throw new ForbiddenException(
    "You do not have permission to manage members of this board",
  );
}

/** Workspace admins always see member emails; everyone else only when the workspace shows them. */
export async function canSeeMemberEmails(
  db: dbClient,
  userId: string,
  workspaceId: number,
): Promise<boolean> {
  const workspace = await workspaceRepo.getById(db, workspaceId);
  if (workspace?.showEmailsToMembers === true) return true;
  return isWorkspaceAdmin(db, userId, workspaceId);
}

const omitEmail = <T extends { email?: unknown }>({
  email: _email,
  ...rest
}: T) => rest;

/** Drops `email` from a member and its user. */
export const withoutEmails = <
  T extends { email?: unknown; user?: { email?: unknown } | null },
>(
  member: T,
) => ({ ...omitEmail(member), user: member.user && omitEmail(member.user) });
