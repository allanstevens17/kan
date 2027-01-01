// Fork addition: reading from GitHub as a GitHub App. It asks for read access
// to files and nothing else, whatever the app may do.
import crypto from "node:crypto";

const TIMEOUT_MS = 10_000;
const PER_PAGE = 100;
const MAX_PAGES = 10;
/** GitHub's tokens last an hour. */
const TOKEN_MS = 50 * 60_000;
/** How long something read from GitHub is used before it is read again. */
const FRESH_MS = 30_000;
/** The same for where links go and who can open them, which rarely changes. */
const LINKS_FRESH_MS = 5 * 60_000;
/** How old it may be when GitHub doesn't answer. */
const STALE_MS = 60 * 60_000;
export const MAX_FILE_BYTES = 1_000_000;

const TEXT_FILE = /\.(md|markdown|mdx|txt)$/i;
export const isTextFile = (path: string) => TEXT_FILE.test(path);

export class GitHubError extends Error {
  constructor(
    /** 0 when there was no answer. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }

  get isTemporary() {
    // 403 is also how GitHub says there were too many requests.
    return [0, 403, 429].includes(this.status) || this.status >= 500;
  }
}

export interface Repository {
  id: number;
  name: string;
  defaultBranch: string;
  isPrivate: boolean;
}

export interface GitHubUser {
  githubId: number;
  login: string;
}

export interface Installation {
  id: number;
  account: string;
}

// Empty when a compose file passes on what isn't set.
const webUrl = () => process.env.GITHUB_URL || "https://github.com";
const apiUrl = () => process.env.GITHUB_API_URL || "https://api.github.com";

const config = () => {
  const {
    GITHUB_APP_CLIENT_ID: clientId,
    GITHUB_APP_CLIENT_SECRET: clientSecret,
    GITHUB_APP_PRIVATE_KEY: privateKey,
  } = process.env;
  if (!clientId || !clientSecret || !privateKey) return null;
  // Some hosts keep a variable on one line.
  return {
    clientId,
    clientSecret,
    privateKey: privateKey.replace(/\\n/g, "\n"),
  };
};

export const isSetUp = () => !!config();

const needConfig = () => {
  const found = config();
  if (!found) throw new GitHubError(0, "GitHub isn't set up");
  return found;
};

async function send(url: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "kan",
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new GitHubError(0, "GitHub didn't answer");
  }
  // Without what GitHub said, which can hold the name of a private file.
  if (!response.ok)
    throw new GitHubError(
      response.status,
      `GitHub answered with ${response.status}`,
    );
  return response;
}

const get = async <T>(path: string, token: string) =>
  (await (
    await send(`${apiUrl()}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    })
  ).json()) as T;

async function getAll<T>(path: string, token: string, key: string) {
  const all: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await get<Record<string, T[]>>(
      `${path}?per_page=${PER_PAGE}&page=${page}`,
      token,
    );
    const found = body[key] ?? [];
    all.push(...found);
    if (found.length < PER_PAGE) break;
  }
  return all;
}

/**
 * Keeps what was read for half a minute, and lets those who ask at the same time
 * share one request. What can't be read again is used a while longer, unless
 * GitHub says it is gone.
 */
// ponytail: in this process, like the live updates; move it if the API scales out
class Recent<T> {
  private readonly entries = new Map<string, { at: number; value: T }>();
  private readonly running = new Map<string, Promise<T>>();

  constructor(
    private readonly max: number,
    private readonly freshMs = FRESH_MS,
  ) {}

  async get(
    key: string,
    load: () => Promise<T>,
    freshMs = this.freshMs,
  ): Promise<T> {
    const entry = this.entries.get(key);
    if (entry && Date.now() - entry.at < freshMs) return entry.value;
    let running = this.running.get(key);
    if (!running) {
      running = load().finally(() => this.running.delete(key));
      this.running.set(key, running);
    }
    try {
      const value = await running;
      this.entries.delete(key);
      this.entries.set(key, { at: Date.now(), value });
      for (const oldest of this.entries.keys()) {
        if (this.entries.size <= this.max) break;
        this.entries.delete(oldest);
      }
      return value;
    } catch (error) {
      const mayBeUsed =
        entry &&
        error instanceof GitHubError &&
        error.isTemporary &&
        Date.now() - entry.at < STALE_MS;
      if (mayBeUsed) return entry.value;
      this.entries.delete(key);
      throw error;
    }
  }

  clear() {
    this.entries.clear();
  }
}

const slugs = new Recent<string>(1, 60 * 60_000);
const tokens = new Recent<string>(200, TOKEN_MS);
const repositories = new Recent<Repository[]>(200);
const trees = new Recent<{ paths: string[]; isPartial: boolean }>(50);
const access = new Recent<boolean>(1000, LINKS_FRESH_MS);
const files = new Recent<{ text: string | null; updatedAt: string | null }>(50);

/** For tests, and after someone changed what the app may see. */
export const forgetAll = () => {
  for (const recent of [repositories, trees, access, files]) recent.clear();
};

/** Proves to GitHub that this is the app. */
const appToken = () => {
  const { clientId, privateKey } = needConfig();
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  // A minute back, as clocks differ. GitHub allows ten minutes at most.
  const signed = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iat: now - 60,
    exp: now + 9 * 60,
    iss: clientId,
  })}`;
  const signature = crypto
    .sign("RSA-SHA256", Buffer.from(signed), privateKey)
    .toString("base64url");
  return `${signed}.${signature}`;
};

/** To one repository, if it says which. */
const installationToken = (installationId: number, repositoryId?: number) =>
  tokens.get(`${installationId} ${repositoryId ?? ""}`, async () => {
    const response = await send(
      `${apiUrl()}/app/installations/${installationId}/access_tokens`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${appToken()}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          permissions: { contents: "read" },
          ...(repositoryId && { repository_ids: [repositoryId] }),
        }),
      },
    );
    return ((await response.json()) as { token: string }).token;
  });

/**
 * Where someone signs in to GitHub to show which accounts are theirs. People
 * have more than one, so GitHub can be told to ask which to use.
 */
export const signInUrl = (
  state: string,
  redirectUri: string,
  asksWhich = false,
) =>
  `${webUrl()}/login/oauth/authorize?${new URLSearchParams({
    client_id: needConfig().clientId,
    redirect_uri: redirectUri,
    state,
    ...(asksWhich && { prompt: "select_account" }),
  }).toString()}`;

/** Where someone chooses which repositories the app may read. */
export const chooseRepositoriesUrl = async (state: string) => {
  const slug = await slugs.get(
    "app",
    async () => (await get<{ slug: string }>("/app", appToken())).slug,
  );
  return `${webUrl()}/apps/${slug}/installations/new?state=${encodeURIComponent(state)}`;
};

interface RawRepository {
  id: number;
  full_name: string;
  default_branch: string;
  private?: boolean;
}

const toRepository = (raw: RawRepository): Repository => ({
  id: raw.id,
  name: raw.full_name,
  defaultBranch: raw.default_branch,
  isPrivate: raw.private !== false,
});

/** Good for a few questions about whoever just signed in. It isn't kept. */
export async function getUserToken(code: string) {
  const { clientId, clientSecret } = needConfig();
  const response = await send(`${webUrl()}/login/oauth/access_token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
    }),
  });
  // A used or expired code is answered with 200 and an error.
  const { access_token: token } = (await response.json()) as {
    access_token?: string;
  };
  if (!token) throw new GitHubError(401, "GitHub didn't accept the sign-in");
  return token;
}

/** Whose token it is. */
export const getUser = async (token: string): Promise<GitHubUser> => {
  const { id, login } = await get<{ id: number; login: string }>(
    "/user",
    token,
  );
  return { githubId: id, login };
};

/**
 * The accounts that someone can reach through the app, with the repositories
 * they can open themselves.
 */
export async function getReachable(
  token: string,
): Promise<(Installation & { repositories: Repository[] })[]> {
  const installations = await getAll<{
    id: number;
    account: { login: string };
  }>("/user/installations", token, "installations");
  return Promise.all(
    installations.map(async ({ id, account }) => ({
      id,
      account: account.login,
      repositories: (
        await getAll<RawRepository>(
          `/user/installations/${id}/repositories`,
          token,
          "repositories",
        )
      ).map(toRepository),
    })),
  );
}

/** What the app was given on an account. */
export const getRepositories = (installationId: number) =>
  repositories.get(String(installationId), async () =>
    (
      await getAll<RawRepository>(
        "/installation/repositories",
        await installationToken(installationId),
        "repositories",
      )
    ).map(toRepository),
  );

/** Could lead to another place than the one it is in. */
const isStray = (part: string) =>
  !part || part === "." || part === ".." || /[\\/]/.test(part);

const encodePath = (path: string) => {
  const parts = path.split("/");
  if (parts.some(isStray)) throw new GitHubError(404, "No such path");
  return parts.map(encodeURIComponent).join("/");
};

/** Whether someone can open the repository on GitHub themselves. */
export const canOpen = (
  installationId: number,
  { id, name, isPrivate }: Repository,
  { githubId, login }: GitHubUser,
) =>
  !isPrivate
    ? Promise.resolve(true)
    : access.get(JSON.stringify([installationId, name, githubId]), async () => {
        try {
          const { permission, user } = await get<{
            permission: string;
            user: { id: number } | null;
          }>(
            `/repos/${name}/collaborators/${encodeURIComponent(login)}/permission`,
            await installationToken(installationId, id),
          );
          // Someone else can take a name that was given up.
          return permission !== "none" && user?.id === githubId;
        } catch (error) {
          // There is nobody with that name any more.
          if (error instanceof GitHubError && error.status === 404)
            return false;
          throw error;
        }
      });

/** The files of a repository that can be shown. */
export const getTextFiles = (
  installationId: number,
  { id, name, defaultBranch }: Repository,
  isForLinks = false,
) => {
  const load = async () => {
    const token = await installationToken(installationId, id);
    try {
      const { tree, truncated } = await get<{
        tree: { path: string; type: string }[];
        truncated: boolean;
      }>(
        `/repos/${name}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
        token,
      );
      return {
        paths: tree
          .filter(
            ({ path, type }) =>
              type === "blob" &&
              isTextFile(path) &&
              !path.split("/").some(isStray),
          )
          .map(({ path }) => path),
        isPartial: truncated,
      };
    } catch (error) {
      // A repository without anything in it.
      if (error instanceof GitHubError && [404, 409].includes(error.status))
        return { paths: [], isPartial: false };
      throw error;
    }
  };
  return trees.get(
    `${installationId} ${name} ${defaultBranch}`,
    load,
    isForLinks ? LINKS_FRESH_MS : undefined,
  );
};

/**
 * Null as soon as it is too big. The size GitHub gives can be missing, or be
 * what was sent before it is unpacked.
 */
async function readText(response: Response) {
  const parts: Uint8Array[] = [];
  let size = 0;
  const body: AsyncIterable<Uint8Array> | null = response.body;
  if (!body) return "";
  for await (const part of body) {
    size += part.byteLength;
    // Leaving the loop also stops the download.
    if (size > MAX_FILE_BYTES) return null;
    parts.push(part);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** A file as it is now, or null text if it is too big to show. */
export const readFile = (
  installationId: number,
  input: {
    repositoryId: number;
    repository: string;
    branch: string;
    path: string;
  },
) => {
  const { repositoryId, repository, branch, path } = input;
  return files.get(
    JSON.stringify([installationId, repository, branch, path]),
    async () => {
      const token = await installationToken(installationId, repositoryId);
      const [response, commits] = await Promise.all([
        send(
          `${apiUrl()}/repos/${repository}/contents/${encodePath(path)}?${new URLSearchParams({ ref: branch }).toString()}`,
          {
            headers: {
              accept: "application/vnd.github.raw+json",
              authorization: `Bearer ${token}`,
            },
          },
        ),
        // Only to say when it changed, so the file is shown without it too.
        get<{ commit: { committer: { date: string } | null } }[]>(
          `/repos/${repository}/commits?${new URLSearchParams({ sha: branch, path, per_page: "1" }).toString()}`,
          token,
        ).catch(() => []),
      ]);
      const updatedAt = commits[0]?.commit.committer?.date ?? null;
      const size = Number(response.headers.get("content-length") ?? 0);
      if (size > MAX_FILE_BYTES) {
        await response.body?.cancel();
        return { text: null, updatedAt };
      }
      return { text: await readText(response), updatedAt };
    },
  );
};

export const fileUrl = (
  input: { repository: string; branch: string; path: string },
  action: "blob" | "edit" = "blob",
) =>
  `${webUrl()}/${input.repository}/${action}/${encodePath(input.branch)}/${encodePath(input.path)}`;

/** The parts of a link to a file on GitHub, or null for anything else. */
export function parseFileUrl(link: string) {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.origin !== new URL(webUrl()).origin) return null;
  let parts: string[];
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  // A slash or dots that were hidden in the link.
  if (parts.some(isStray)) return null;
  const [owner, repository, view, ...rest] = parts;
  if (!owner || !repository || rest.length < 2) return null;
  if (!["blob", "edit", "raw", "blame"].includes(view ?? "")) return null;
  // Where the branch ends isn't in the link: a branch can have slashes in it.
  return { repository: `${owner}/${repository}`, branchAndPath: rest };
}
