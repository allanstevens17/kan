// Fork addition: files on GitHub, shown on boards and cards.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";

import type {
  GitHubConnection,
  GitHubFilePlace,
} from "@kan/db/repository/github.repo";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardTabRepo from "@kan/db/repository/boardTab.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as githubRepo from "@kan/db/repository/github.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import { decryptToken, encryptToken } from "@kan/server/utils/encryption";
import {
  assertBoardAccess,
  assertCanEdit,
  assertPermission,
} from "@kan/server/utils/permissions";

import type { GitHubFileStatus, GitHubLinkAccess } from "./dto/github.dto.js";
import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { isRestricted, splitHeader, titleOf } from "./file-header.js";
import * as github from "./github.client.js";
import { findFiles, wikiTargets } from "./wiki-links.js";

const log = createLogger("github");

const SIGN_IN_MS = 60 * 60_000;
const FILES_LISTED = 50;
const MAX_TAB_NAME_LENGTH = 100;

interface State {
  kind: "state";
  until: number;
  userId: string;
  workspacePublicId: string;
  origin: string;
}

interface Ticket {
  kind: "ticket";
  until: number;
  userId: string;
  workspacePublicId: string;
  installationId: number;
  account: string;
  /** What this person can open of it. */
  repositories: { id: number; name: string }[];
}

/** Someone signing in only to show which account is theirs. */
interface ReaderState {
  kind: "reader";
  until: number;
  userId: string;
  /** Where they were, on one of our own addresses. */
  returnUrl: string;
}

type Sealed = State | Ticket | ReaderState;

/** Something only this server can have written. */
const seal = (value: Sealed) => encryptToken(JSON.stringify(value));

function unseal<T extends Sealed>(text: string, kind: T["kind"]): T | null {
  try {
    const value = JSON.parse(decryptToken(text)) as T;
    return value.kind === kind && value.until > Date.now() ? value : null;
  } catch {
    return null;
  }
}

const baseUrl = () =>
  process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";

/** One of this server's own addresses: the one the person is using. */
const ownOrigin = (origin: string | undefined) => {
  const base = new URL(baseUrl()).origin;
  const others = process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",") ?? [];
  return origin && others.map((other) => other.trim()).includes(origin)
    ? origin
    : base;
};

/** The page someone was on, or the start page if it isn't one of ours. */
const ownUrl = (origin: string, path: string) => {
  try {
    const url = new URL(path, origin);
    return url.origin === origin ? url.href : origin;
  } catch {
    return origin;
  }
};

const redirectUri = () => `${baseUrl()}/api/v1/github/callback`;
const settingsUrl = (origin: string, query = "") =>
  `${origin}/settings/integrations${query}`;

const REFUSALS: Record<Exclude<GitHubFileStatus, "ok">, string> = {
  restricted: "This file is marked as restricted, so it can't be shown",
  missing: "There is no such file on GitHub",
  not_connected: "This workspace isn't connected to that repository",
  too_large: "This file is too big to show",
  unavailable: "GitHub didn't answer. Try again in a moment",
};

const refuse = (code: string, message: string) =>
  new BadRequestException({ code, message });

/** Throws on what isn't GitHub's doing. */
const note = (error: unknown) => {
  if (!(error instanceof github.GitHubError)) throw error;
  log.warn({ status: error.status }, "Couldn't read from GitHub");
  return error;
};

const unavailable = (error: unknown) => {
  note(error);
  return new ServiceUnavailableException({
    code: "unavailable",
    message: REFUSALS.unavailable,
  });
};

@Injectable()
export class GitHubService {
  /** Connecting a repository, and putting its files where others see them. */
  private async managed(workspacePublicId: string, userId: string) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, workspacePublicId),
      "Workspace not found",
    );
    await assertPermission(db, userId, workspace.id, "workspace:manage");
    return workspace;
  }

  /** What an account gave Kan, as far as it was chosen for this workspace. */
  private async repositories(connection: GitHubConnection) {
    const given = await github.getRepositories(connection.installationId);
    return given.filter(({ id }) => connection.repositoryIds.includes(id));
  }

  async getAccounts(input: { workspacePublicId: string; userId: string }) {
    const workspace = await this.managed(input.workspacePublicId, input.userId);
    const connections = await githubRepo.getConnections(db, workspace.id);
    return {
      isSetUp: github.isSetUp(),
      results: await Promise.all(
        connections.map(async (connection) => ({
          publicId: connection.publicId,
          account: connection.account,
          repositories: await this.repositories(connection).then(
            (found) => found.map(({ name }) => name).sort(),
            (error: unknown) => {
              note(error);
              return null;
            },
          ),
        })),
      ),
    };
  }

  async startSignIn(input: {
    workspacePublicId: string;
    userId: string;
    origin: string | undefined;
  }) {
    await this.managed(input.workspacePublicId, input.userId);
    if (!github.isSetUp())
      throw refuse("not_set_up", "GitHub isn't set up on this server");
    const state = seal({
      kind: "state",
      until: Date.now() + SIGN_IN_MS,
      userId: input.userId,
      workspacePublicId: input.workspacePublicId,
      origin: ownOrigin(input.origin),
    });
    return { url: github.signInUrl(state, redirectUri(), true) };
  }

  /**
   * Where the browser goes when it comes back from GitHub. That is always to
   * the same address, and the person may have left from another one.
   */
  afterGitHub(query: { code?: string; state?: string; error?: string }) {
    const reader = query.state
      ? unseal<ReaderState>(query.state, "reader")
      : null;
    if (reader && query.state)
      return query.code
        ? `${new URL(reader.returnUrl).origin}/api/v1/github/account?${new URLSearchParams({ code: query.code, state: query.state }).toString()}`
        : reader.returnUrl;
    const state = query.state ? unseal<State>(query.state, "state") : null;
    if (!state || !query.state || query.error)
      return settingsUrl(state?.origin ?? baseUrl());
    // From choosing repositories. Who that was still has to be shown.
    if (!query.code) return github.signInUrl(query.state, redirectUri());
    return settingsUrl(
      state.origin,
      `?${new URLSearchParams({ github: query.code, state: query.state }).toString()}`,
    );
  }

  /** For someone who only wants the links in files to open. */
  startReaderSignIn(input: {
    userId: string;
    path: string;
    origin: string | undefined;
  }) {
    if (!github.isSetUp())
      throw refuse("not_set_up", "GitHub isn't set up on this server");
    const state = seal({
      kind: "reader",
      until: Date.now() + SIGN_IN_MS,
      userId: input.userId,
      returnUrl: ownUrl(ownOrigin(input.origin), input.path),
    });
    return { url: github.signInUrl(state, redirectUri(), true) };
  }

  /** Remembers whose account it is, and gives the page to go back to. */
  async finishReaderSignIn(input: {
    code: string;
    state: string;
    userId: string;
  }) {
    const state = unseal<ReaderState>(input.state, "reader");
    // Otherwise someone could be given another person's account.
    if (state?.userId !== input.userId) return baseUrl();
    try {
      const token = await github.getUserToken(input.code);
      await githubRepo.saveUser(db, {
        userId: input.userId,
        ...(await github.getUser(token)),
      });
      // They may have been let in just now.
      github.forgetAll();
    } catch (error) {
      // The page still offers to sign in.
      note(error);
    }
    return state.returnUrl;
  }

  async finishSignIn(input: { code: string; state: string; userId: string }) {
    const state = unseal<State>(input.state, "state");
    // Otherwise someone could be made to connect another person's account.
    if (state?.userId !== input.userId)
      throw refuse("sign_in_expired", "Connect GitHub again from the settings");
    const { workspacePublicId, userId } = state;
    const workspace = await this.managed(workspacePublicId, userId);

    let found: Awaited<ReturnType<typeof github.getReachable>>;
    let person: github.GitHubUser;
    let chooseRepositoriesUrl: string;
    try {
      const token = await github.getUserToken(input.code);
      [found, person, chooseRepositoriesUrl] = await Promise.all([
        github.getReachable(token),
        github.getUser(token),
        github.chooseRepositoriesUrl(
          seal({ ...state, until: Date.now() + SIGN_IN_MS }),
        ),
      ]);
    } catch (error) {
      if (error instanceof github.GitHubError && error.status === 401)
        throw refuse(
          "sign_in_expired",
          "Connect GitHub again from the settings",
        );
      throw unavailable(error);
    }
    github.forgetAll();
    await githubRepo.saveUser(db, { userId, ...person });

    const connected = new Map(
      (await githubRepo.getConnections(db, workspace.id)).map(
        ({ installationId, repositoryIds }) => [installationId, repositoryIds],
      ),
    );
    // Signing in changes nothing yet. An account can hold the files of several
    // workspaces, so each repository has to be chosen for this one.
    return {
      workspacePublicId,
      chooseRepositoriesUrl,
      results: found.map(({ id, account, repositories }) => {
        const names = (some: typeof repositories) =>
          some.map(({ name }) => name).sort();
        const chosen = connected.get(id);
        return {
          account,
          repositories: names(repositories),
          connectedRepositories: names(
            repositories.filter((repository) =>
              chosen?.includes(repository.id),
            ),
          ),
          isConnected: !!chosen,
          ticket: seal({
            kind: "ticket",
            until: Date.now() + SIGN_IN_MS,
            userId,
            workspacePublicId,
            installationId: id,
            account,
            repositories: repositories.map(({ id, name }) => ({ id, name })),
          }),
        };
      }),
    };
  }

  async connect(input: {
    workspacePublicId: string;
    ticket: string;
    repositories: string[];
    userId: string;
  }) {
    const workspace = await this.managed(input.workspacePublicId, input.userId);
    const ticket = unseal<Ticket>(input.ticket, "ticket");
    if (
      ticket?.userId !== input.userId ||
      ticket.workspacePublicId !== workspace.publicId
    )
      throw refuse("sign_in_expired", "Connect GitHub again from the settings");
    const chosen = ticket.repositories.filter(({ name }) =>
      input.repositories.includes(name),
    );
    if (chosen.length !== new Set(input.repositories).size)
      throw refuse("not_connected", "You can't open that repository on GitHub");
    await githubRepo.connect(db, {
      workspaceId: workspace.id,
      installationId: ticket.installationId,
      account: ticket.account,
      repositoryIds: chosen.map(({ id }) => id),
      reachableIds: ticket.repositories.map(({ id }) => id),
      createdBy: input.userId,
    });
    return this.getAccounts(input);
  }

  async disconnect(input: {
    workspacePublicId: string;
    connectionPublicId: string;
    userId: string;
  }) {
    const workspace = await this.managed(input.workspacePublicId, input.userId);
    const isDisconnected = await githubRepo.disconnect(db, {
      workspaceId: workspace.id,
      connectionPublicId: input.connectionPublicId,
    });
    if (!isDisconnected) throw new NotFoundException("Account not found");
  }

  private async findRepository(workspaceId: number, name: string) {
    for (const connection of await githubRepo.getConnections(db, workspaceId)) {
      const repository = await this.repositories(connection).then(
        (found) =>
          found.find((one) => one.name.toLowerCase() === name.toLowerCase()),
        // Another account may have it.
        (error: unknown) => {
          note(error);
          return undefined;
        },
      );
      if (repository) return { connection, repository };
    }
    throw refuse("not_connected", REFUSALS.not_connected);
  }

  async searchFiles(input: {
    workspacePublicId: string;
    repository: string;
    query?: string;
    userId: string;
  }) {
    const workspace = await this.managed(input.workspacePublicId, input.userId);
    const { connection, repository } = await this.findRepository(
      workspace.id,
      input.repository,
    );
    const { paths, isPartial } = await github
      .getTextFiles(connection.installationId, repository)
      .catch((error: unknown) => {
        throw unavailable(error);
      });
    const words = (input.query ?? "").toLowerCase().split(/\s+/);
    const found = paths.filter((path) => {
      const lower = path.toLowerCase();
      return words.every((word) => lower.includes(word));
    });
    return {
      results: found.slice(0, FILES_LISTED).map((path) => ({
        path,
        url: github.fileUrl({
          repository: repository.name,
          branch: repository.defaultBranch,
          path,
        }),
      })),
      hasMore: isPartial || found.length > FILES_LISTED,
    };
  }

  /** Reads the file as it is now. Never says what is in a restricted one. */
  private async read(
    place: Omit<GitHubFilePlace, "connectionId">,
    connection: GitHubConnection,
    workspaceId: number,
  ) {
    const { path } = place;
    let repository = place.repository;
    // GitHub's own word for the default branch, until the real one is known.
    let branch = place.branch ?? "HEAD";
    const answer = (
      status: GitHubFileStatus,
      file?: {
        title: string;
        header: string;
        content: string;
        updatedAt: string | null;
      },
    ) => ({
      title: path.split("/").pop() ?? path,
      header: "",
      content: "",
      updatedAt: null,
      ...file,
      status,
      repository,
      path,
      url: github.fileUrl({ repository, branch, path }),
      editUrl: github.fileUrl({ repository, branch, path }, "edit"),
    });

    // A board can be moved to another workspace, and its files with it.
    if (connection.deletedAt || connection.workspaceId !== workspaceId)
      return answer("not_connected");
    const failed = (error: unknown, notFound: GitHubFileStatus) => {
      const { status, isTemporary } = note(error);
      if (isTemporary) return answer("unavailable");
      return answer(status === 404 ? notFound : "not_connected");
    };

    try {
      const found = (await this.repositories(connection)).find(
        ({ id }) => id === place.repositoryId,
      );
      if (!found) return answer("not_connected");
      repository = found.name;
      branch = place.branch ?? found.defaultBranch;
    } catch (error) {
      return failed(error, "not_connected");
    }
    try {
      const { text, updatedAt } = await github.readFile(
        connection.installationId,
        { repositoryId: place.repositoryId, repository, branch, path },
      );
      if (text === null) return answer("too_large");
      if (isRestricted(text)) return answer("restricted");
      const { header, body } = splitHeader(text);
      return answer("ok", {
        title: titleOf(path, header, body),
        header,
        content: body,
        updatedAt: updatedAt && new Date(updatedAt).toISOString(),
      });
    } catch (error) {
      return failed(error, "missing");
    }
  }

  /**
   * Whether someone can open what is in the repository on GitHub themselves,
   * and if so, which files the text links to.
   */
  private async links(
    file: {
      repositoryId: number;
      branch: string | null;
      path: string;
      connection: GitHubConnection;
    },
    text: string,
    userId: string,
  ): Promise<{
    linkAccess: GitHubLinkAccess;
    links: { target: string; url: string }[];
  }> {
    const { connection } = file;
    try {
      const repository = (await this.repositories(connection)).find(
        ({ id }) => id === file.repositoryId,
      );
      if (!repository) return { linkAccess: "no_access", links: [] };
      // Connecting a repository takes being able to open it.
      let isAllowed = !repository.isPrivate || connection.createdBy === userId;
      if (!isAllowed) {
        const people = await githubRepo.getUsers(db, userId);
        if (!people.length) return { linkAccess: "sign_in", links: [] };
        const answers = await Promise.all(
          people.map((person) =>
            github.canOpen(connection.installationId, repository, person),
          ),
        );
        isAllowed = answers.includes(true);
      }
      if (!isAllowed) return { linkAccess: "no_access", links: [] };

      const targets = wikiTargets(text);
      if (!targets.length) return { linkAccess: "ok", links: [] };
      const branch = file.branch ?? repository.defaultBranch;
      const { paths } = await github.getTextFiles(
        connection.installationId,
        { ...repository, defaultBranch: branch },
        true,
      );
      return {
        linkAccess: "ok",
        links: findFiles(targets, paths, file.path).map(({ target, path }) => ({
          target,
          url: github.fileUrl({ repository: repository.name, branch, path }),
        })),
      };
    } catch (error) {
      // The file can be read without them.
      note(error);
      return { linkAccess: "unavailable", links: [] };
    }
  }

  /** Whoever can see the board or card it is on can read it. */
  async getFile(input: { filePublicId: string; userId: string }) {
    const file = await assertFound(
      githubRepo.getFile(db, input.filePublicId),
      `File with public ID ${input.filePublicId} not found`,
    );
    const { board, connection } = file;
    await assertPermission(
      db,
      input.userId,
      board.workspaceId,
      file.isOnCard ? "card:view" : "board:view",
    );
    await assertBoardAccess(db, input.userId, board);
    const shown = await this.read(file, connection, board.workspaceId);
    return {
      publicId: file.publicId,
      ...shown,
      ...(shown.status === "ok"
        ? await this.links(
            file,
            `${shown.header}\n${shown.content}`,
            input.userId,
          )
        : { linkAccess: "unavailable" as const, links: [] }),
    };
  }

  /** From a link to where the file is, if it is there and may be shown. */
  private async placeOf(link: string, workspaceId: number) {
    const parsed = github.parseFileUrl(link);
    if (!parsed)
      throw refuse("not_a_file", "That isn't the address of a file on GitHub");
    const { connection, repository } = await this.findRepository(
      workspaceId,
      parsed.repository,
    );
    const branchAndPath = parsed.branchAndPath.join("/");
    const isDefault = branchAndPath.startsWith(`${repository.defaultBranch}/`);
    const [firstPart = "", ...rest] = parsed.branchAndPath;
    const place = {
      connectionId: connection.id,
      repositoryId: repository.id,
      repository: repository.name,
      branch: isDefault || firstPart === "HEAD" ? null : firstPart,
      path: isDefault
        ? branchAndPath.slice(repository.defaultBranch.length + 1)
        : rest.join("/"),
    };
    if (!github.isTextFile(place.path))
      throw refuse("not_text", "Only Markdown and text files can be shown");
    const file = await this.read(place, connection, workspaceId);
    if (file.status !== "ok") throw refuse(file.status, REFUSALS[file.status]);
    return { place, title: file.title };
  }

  async addToBoard(input: {
    boardPublicId: string;
    url: string;
    parentPage?: string | null;
    userId: string;
  }) {
    const board = await assertFound(
      boardRepo
        .getWorkspaceAndBoardIdByBoardPublicId(db, input.boardPublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      `Board with public ID ${input.boardPublicId} not found`,
    );
    await assertCanEdit(
      db,
      input.userId,
      board.workspaceId,
      "board:edit",
      board.createdBy ?? null,
    );
    await assertBoardAccess(db, input.userId, board);
    await this.assertCanShow(input.userId, board.workspaceId);
    if (input.parentPage && !board.isPagesArea)
      throw new BadRequestException(
        "Only pages in a workspace's Pages area can be under another page",
      );
    const { place, title } = await this.placeOf(input.url, board.workspaceId);
    const filePublicId = await boardTabRepo.createFilePage(db, {
      board,
      name: title.slice(0, MAX_TAB_NAME_LENGTH),
      file: place,
      parent: input.parentPage,
      createdBy: input.userId,
    });
    if (!filePublicId)
      throw new NotFoundException("The page to put it under wasn't found");
    publishBoardChange(board.id);
    return this.getFile({ filePublicId, userId: input.userId });
  }

  private assertCanShow(userId: string, workspaceId: number) {
    return assertPermission(db, userId, workspaceId, "workspace:manage").catch(
      (error: unknown) => {
        if (error instanceof ForbiddenException)
          throw new ForbiddenException(
            "Only an admin can show files from GitHub",
          );
        throw error;
      },
    );
  }

  private async card(
    cardPublicId: string,
    userId: string,
    permission: "card:view" | "card:edit",
  ) {
    const card = await assertFound(
      cardRepo.getWorkspaceAndCardIdByCardPublicId(db, cardPublicId),
      `Card with public ID ${cardPublicId} not found`,
    );
    if (permission === "card:view")
      await assertPermission(db, userId, card.workspaceId, permission);
    else
      await assertCanEdit(
        db,
        userId,
        card.workspaceId,
        permission,
        card.createdBy,
      );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });
    return card;
  }

  async getCardFiles(input: { cardPublicId: string; userId: string }) {
    const card = await this.card(input.cardPublicId, input.userId, "card:view");
    return { results: await githubRepo.getCardFiles(db, card.id) };
  }

  async addToCard(input: {
    cardPublicId: string;
    url: string;
    userId: string;
  }) {
    const card = await this.card(input.cardPublicId, input.userId, "card:edit");
    await this.assertCanShow(input.userId, card.workspaceId);
    const { place } = await this.placeOf(input.url, card.workspaceId);
    const filePublicId = await githubRepo.addToCard(db, {
      ...place,
      cardId: card.id,
      createdBy: input.userId,
    });
    publishBoardChange(card.boardId, input.cardPublicId);
    return this.getFile({ filePublicId, userId: input.userId });
  }

  async removeFromCard(input: {
    cardPublicId: string;
    filePublicId: string;
    userId: string;
  }) {
    const card = await this.card(input.cardPublicId, input.userId, "card:edit");
    const isRemoved = await githubRepo.removeFromCard(db, {
      cardId: card.id,
      filePublicId: input.filePublicId,
    });
    if (!isRemoved) throw new NotFoundException("File not found");
    publishBoardChange(card.boardId, input.cardPublicId);
  }
}
