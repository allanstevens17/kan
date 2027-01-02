import { Injectable } from "@nestjs/common";

import type { AgentGuideOwner } from "@kan/db/repository/agentGuide.repo";
import { agentBoardIds, currentAgent } from "@kan/db/agent-context";
import * as agentGuideRepo from "@kan/db/repository/agentGuide.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { getAssignedCards } from "@kan/server/utils/agents";
import {
  assertPermission,
  getUserPermissions,
  hasPermission,
} from "@kan/server/utils/permissions";

import { assertFound } from "../../common/assert-found.util.js";
import { db } from "../../common/session.util.js";
import { PageUpkeepService } from "../page-upkeep/page-upkeep.service.js";
import { QuestionService } from "../question/question.service.js";
import { writeOrientation } from "./orientation.js";

const VERSIONS_SHOWN = 20;

@Injectable()
export class AgentGuideService {
  constructor(
    private readonly questions: QuestionService,
    private readonly upkeep: PageUpkeepService,
  ) {}

  private async workspaceId(workspacePublicId: string) {
    const workspace = await assertFound(
      workspaceRepo
        .getByPublicId(db, workspacePublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      "Workspace not found",
    );
    return workspace.id;
  }

  private async read(owner: AgentGuideOwner, canEdit: boolean) {
    const versions = await agentGuideRepo.getVersions(
      db,
      owner,
      VERSIONS_SHOWN,
    );
    return {
      content: versions[0]?.content ?? "",
      canEdit,
      versions: versions.map((version) => ({
        publicId: version.publicId,
        content: version.content,
        savedAt: version.createdAt.toISOString(),
        savedBy: version.author?.name ?? null,
      })),
    };
  }

  private async save(owner: AgentGuideOwner, content: string, userId: string) {
    const trimmed = content.trim();
    const current = await agentGuideRepo.getCurrent(db, owner);
    if ((current?.content ?? "") !== trimmed)
      await agentGuideRepo.addVersion(db, owner, {
        content: trimmed,
        createdBy: userId,
      });
    return this.read(owner, true);
  }

  async getForWorkspace(input: { workspacePublicId: string; userId: string }) {
    const workspaceId = await this.workspaceId(input.workspacePublicId);
    await assertPermission(db, input.userId, workspaceId, "workspace:view");
    return this.read(
      { workspaceId },
      await hasPermission(db, input.userId, workspaceId, "workspace:edit"),
    );
  }

  async saveForWorkspace(input: {
    workspacePublicId: string;
    content: string;
    userId: string;
  }) {
    const workspaceId = await this.workspaceId(input.workspacePublicId);
    await assertPermission(db, input.userId, workspaceId, "workspace:edit");
    return this.save({ workspaceId }, input.content, input.userId);
  }

  getForUser(userId: string) {
    return this.read({ userId }, true);
  }

  saveForUser(input: { content: string; userId: string }) {
    return this.save({ userId: input.userId }, input.content, input.userId);
  }

  async orientation(input: { userId: string; workspace?: string }) {
    const [user, memberships, personal] = await Promise.all([
      assertFound(userRepo.getById(db, input.userId), "User not found"),
      workspaceRepo.getAllByUserId(db, input.userId),
      agentGuideRepo.getCurrent(db, { userId: input.userId }),
    ]);

    // Only workspaces this person may view are ever listed or matched.
    const viewable = await Promise.all(
      memberships.map(async ({ role, workspace }) => {
        const id = await this.workspaceId(workspace.publicId);
        const rights = await getUserPermissions(db, input.userId, id);
        if (!rights?.permissions.includes("workspace:view")) return null;
        const guide = await agentGuideRepo.getCurrent(db, { workspaceId: id });
        return {
          id,
          publicId: workspace.publicId,
          name: workspace.name,
          slug: workspace.slug,
          role,
          guide: guide?.content ?? "",
          hasGuide: !!guide?.content,
          permissions: rights.permissions,
          someBoards: !!agentBoardIds(input.userId, id),
        };
      }),
    );
    const workspaces = viewable.filter((workspace) => workspace !== null);

    const wanted = input.workspace?.trim().toLowerCase();
    const match = wanted
      ? await assertFound(
          Promise.resolve(
            workspaces.find((w) => w.publicId === wanted) ??
              workspaces.find((w) => w.slug.toLowerCase() === wanted) ??
              workspaces.find((w) => w.name.toLowerCase() === wanted),
          ),
          "Workspace not found",
        )
      : undefined;

    const agent = currentAgent();
    const asked = agent ? await this.questions.getAsked(input.userId) : null;
    const kept = agent ? await this.upkeep.getMine(input.userId) : null;

    return {
      text: writeOrientation({
        userName: user.name ?? user.email,
        agent,
        cards: await getAssignedCards(db, input.userId),
        questions: asked?.results.filter(({ hasNews }) => hasNews),
        duePages: kept?.results.filter(({ isDue }) => isDue),
        workspaces,
        personal: personal?.content ?? "",
        selected: match,
      }),
      workspace: match ? { publicId: match.publicId } : null,
    };
  }

  /** Only the ones this person may view, as if the others weren't there. */
  async workspacesOf(input: { userId: string; publicIds: string[] }) {
    const found = await agentGuideRepo.getWorkspacesHolding(
      db,
      input.publicIds,
    );
    const viewable = await Promise.all(
      found.map(({ id }) =>
        hasPermission(db, input.userId, id, "workspace:view"),
      ),
    );
    return {
      results: found
        .filter((_, index) => viewable[index])
        .map(({ publicId, name, slug }) => ({ publicId, name, slug })),
    };
  }
}
