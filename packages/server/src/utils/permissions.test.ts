import { beforeEach, describe, expect, it, vi } from "vitest";

import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";

import {
  assertCanDelete,
  assertCanDeleteWorkspace,
  assertCanEdit,
  assertCanManageBoardMembers,
  assertContainedDeletesNotRevoked,
  assertNotOwner,
  assertNotRevoked,
  filterBoardAssignable,
} from "./permissions";

vi.mock("@kan/db/repository/boardMember.repo", () => ({
  getWorkspaceMemberIds: vi.fn(),
  isOpenToWorkspace: vi.fn(),
}));
vi.mock("@kan/db/repository/member.repo", () => ({}));
vi.mock("@kan/db/repository/permission.repo", () => ({
  getMemberWithRole: vi.fn(),
  getPermissionsByRoleId: vi.fn(),
  getMemberPermissionOverride: vi.fn(),
}));

const db = {} as never;
const admin = { id: 1, role: "admin" };
const onBoard = { id: 2, role: "member" };
const offBoard = { id: 3, role: "member" };

describe("filterBoardAssignable", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps workspace admins and board members on regular boards", async () => {
    vi.mocked(boardMemberRepo.getWorkspaceMemberIds).mockResolvedValueOnce([2]);

    await expect(
      filterBoardAssignable(db, { id: 9, type: "regular" }, [
        admin,
        onBoard,
        offBoard,
      ]),
    ).resolves.toEqual([admin, onBoard]);
  });

  it("leaves a Pages area open to the whole workspace", async () => {
    vi.mocked(boardMemberRepo.getWorkspaceMemberIds).mockResolvedValueOnce([]);
    vi.mocked(boardMemberRepo.isOpenToWorkspace).mockResolvedValueOnce(true);

    await expect(
      filterBoardAssignable(db, { id: 9, type: "regular" }, [offBoard]),
    ).resolves.toEqual([offBoard]);
  });

  it("leaves template boards open to the whole workspace", async () => {
    await expect(
      filterBoardAssignable(db, { id: 9, type: "template" }, [offBoard]),
    ).resolves.toEqual([offBoard]);
    expect(boardMemberRepo.getWorkspaceMemberIds).not.toHaveBeenCalled();
  });
});

// Fork behaviour: the creator may delete or edit their own item when their
// role simply lacks the right, but not when the right was denied to them by
// name with a per-member override.
describe("creator rule for delete and edit", () => {
  const workspaceId = 7;
  const me = "user_me";
  const someoneElse = "user_other";

  const asMember = (role: "admin" | "member") =>
    vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue({
      id: 42,
      publicId: "member_42",
      role,
      roleId: null,
    });

  const withOverride = (granted: boolean | null) =>
    vi
      .mocked(permissionRepo.getMemberPermissionOverride)
      .mockResolvedValue((granted === null ? undefined : { granted }) as never);

  beforeEach(() => vi.clearAllMocks());

  it("lets a creator delete their own board when the role just lacks board:delete", async () => {
    asMember("member");
    withOverride(null);

    await expect(
      assertCanDelete(db, me, workspaceId, "board:delete", me),
    ).resolves.toBeUndefined();
  });

  it("refuses a creator whose card:delete was revoked by name", async () => {
    asMember("member");
    withOverride(false);

    await expect(
      assertCanDelete(db, me, workspaceId, "card:delete", me),
    ).rejects.toThrow(/do not have permission to delete/);
  });

  it("refuses an admin creator whose card:delete was revoked by name", async () => {
    asMember("admin");
    withOverride(false);

    await expect(
      assertCanDelete(db, me, workspaceId, "card:delete", me),
    ).rejects.toThrow(/do not have permission to delete/);
  });

  it("refuses someone else's item when the role lacks the right", async () => {
    asMember("member");
    withOverride(null);

    await expect(
      assertCanDelete(db, me, workspaceId, "board:delete", someoneElse),
    ).rejects.toThrow(/do not have permission to delete/);
  });

  it("allows anyone who holds the right, creator or not", async () => {
    asMember("admin");
    withOverride(null);

    await expect(
      assertCanDelete(db, me, workspaceId, "card:delete", someoneElse),
    ).resolves.toBeUndefined();
  });

  it("lets a creator edit their own board when the role just lacks board:edit", async () => {
    asMember("member");
    withOverride(null);

    await expect(
      assertCanEdit(db, me, workspaceId, "board:edit", me),
    ).resolves.toBeUndefined();
  });

  it("refuses a creator whose board:edit was revoked by name", async () => {
    asMember("admin");
    withOverride(false);

    await expect(
      assertCanEdit(db, me, workspaceId, "board:edit", me),
    ).rejects.toThrow(/do not have permission to edit/);
  });

  it("gives a creator nothing once they are no longer an active member", async () => {
    vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue(undefined);
    withOverride(null);

    await expect(
      assertCanDelete(db, me, workspaceId, "card:delete", me),
    ).rejects.toThrow(/do not have permission to delete/);
    await expect(
      assertCanEdit(db, me, workspaceId, "board:edit", me),
    ).rejects.toThrow(/do not have permission to edit/);
  });
});

// Fork behaviour: a member denied a narrower delete by name cannot do it by
// deleting the list or board that holds the items.
describe("assertContainedDeletesNotRevoked", () => {
  beforeEach(() => vi.clearAllMocks());

  const member = {
    id: 42,
    publicId: "member_42",
    role: "member",
    roleId: null,
  };

  it("refuses when one of the contained deletes was revoked by name", async () => {
    vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue(
      member as never,
    );
    vi.mocked(permissionRepo.getMemberPermissionOverride).mockImplementation(((
      _db: unknown,
      _memberId: number,
      permission: string,
    ) =>
      Promise.resolve(
        permission === "card:delete" ? { granted: false } : undefined,
      )) as never);

    await expect(
      assertContainedDeletesNotRevoked(db, "user_me", 7, [
        "list:delete",
        "card:delete",
      ]),
    ).rejects.toThrow(/card:delete/);
  });

  it("passes when nothing was revoked by name", async () => {
    vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue(
      member as never,
    );
    vi.mocked(permissionRepo.getMemberPermissionOverride).mockResolvedValue(
      undefined,
    );

    await expect(
      assertContainedDeletesNotRevoked(db, "user_me", 7, [
        "list:delete",
        "card:delete",
      ]),
    ).resolves.toBeUndefined();
  });
});

// Fork behaviour: the person who created a workspace is its owner.
describe("rights denied by name to an admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue({
      id: 42,
      role: "admin",
    } as never);
  });

  const deny = (denied: string) =>
    vi
      .mocked(permissionRepo.getMemberPermissionOverride)
      .mockImplementation(((
        _db: unknown,
        _memberId: number,
        permission: string,
      ) =>
        Promise.resolve(
          permission === denied ? { granted: false } : undefined,
        )) as never);

  it("assertNotRevoked refuses only the denied right", async () => {
    deny("board:delete");

    await expect(
      assertNotRevoked(db, "user_me", 7, "board:delete"),
    ).rejects.toThrow(/board:delete/);
    await expect(
      assertNotRevoked(db, "user_me", 7, "member:invite"),
    ).resolves.toBeUndefined();
  });

  it("keeps an admin denied member:edit from managing board members", async () => {
    deny("member:edit");

    await expect(
      assertCanManageBoardMembers(db, "user_me", { id: 1, workspaceId: 7 }),
    ).rejects.toThrow(/member:edit/);
  });

  it("lets any other admin manage board members", async () => {
    deny("card:delete");

    await expect(
      assertCanManageBoardMembers(db, "user_me", { id: 1, workspaceId: 7 }),
    ).resolves.toBeUndefined();
  });
});

describe("workspace owner", () => {
  const workspace = { id: 7, createdBy: "user_owner" };

  const activeMembers = (...userIds: string[]) =>
    vi
      .mocked(permissionRepo.getMemberWithRole)
      .mockImplementation(
        (_db, userId) =>
          Promise.resolve(
            userIds.includes(userId)
              ? { id: 1, publicId: "member_1", role: "admin", roleId: null }
              : undefined,
          ) as never,
      );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(permissionRepo.getMemberPermissionOverride).mockResolvedValue(
      undefined,
    );
  });

  it("can't be changed by another admin", () => {
    expect(() =>
      assertNotOwner(workspace, { userId: "user_owner" }, "user_admin"),
    ).toThrow("You can't change the workspace's owner");
  });

  it("can still change their own membership", () => {
    expect(() =>
      assertNotOwner(workspace, { userId: "user_owner" }, "user_owner"),
    ).not.toThrow();
  });

  it("doesn't protect anyone else, or pending invites", () => {
    expect(() =>
      assertNotOwner(workspace, { userId: "user_admin" }, "user_owner"),
    ).not.toThrow();
    expect(() =>
      assertNotOwner({ createdBy: null }, { userId: null }, "user_admin"),
    ).not.toThrow();
  });

  it("is the only one who can delete the workspace", async () => {
    activeMembers("user_owner", "user_admin");

    await expect(
      assertCanDeleteWorkspace(db, "user_owner", workspace),
    ).resolves.toBeUndefined();
    await expect(
      assertCanDeleteWorkspace(db, "user_admin", workspace),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("gives that up by leaving", async () => {
    activeMembers("user_admin");

    await expect(
      assertCanDeleteWorkspace(db, "user_admin", workspace),
    ).resolves.toBeUndefined();
    await expect(
      assertCanDeleteWorkspace(db, "user_owner", workspace),
    ).rejects.toMatchObject({ status: 403 });
  });
});
