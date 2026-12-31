import { beforeEach, describe, expect, it, vi } from "vitest";

import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";

import {
  assertCanDelete,
  assertCanEdit,
  filterBoardAssignable,
} from "./permissions";

vi.mock("@kan/db/repository/boardMember.repo", () => ({
  getWorkspaceMemberIds: vi.fn(),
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
    } as never);

  const withOverride = (granted: boolean | null) =>
    vi
      .mocked(permissionRepo.getMemberPermissionOverride)
      .mockResolvedValue(
        (granted === null ? undefined : { granted }) as never,
      );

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
});
