import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  boardMembers,
  boards,
  githubConnections,
  githubUsers,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import { db } from "../../../common/session.util.js";
import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardService } from "../../board/board.service.js";
import { CardService } from "../../card/card.service.js";
import { ListService } from "../../list/list.service.js";
import { forgetAll } from "../github.client.js";
import { GitHubService } from "../github.service.js";

// Runs against the test database with real permission checks. Only GitHub
// itself isn't real.

const github = new GitHubService();
const tabs = new BoardTabService();
const boardService = new BoardService();
const cardService = new CardService();
const listService = new ListService();

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

// The account "studio" gave the app three repositories. Whoever signs in can
// open the first two.
const INSTALLATION = 77;
const repository = (id: number, name: string) => ({
  id,
  full_name: name,
  default_branch: "main",
  private: true,
});
const GUIDE = repository(1, "studio/guide");
const SITE = repository(2, "studio/site");
const SECRET = repository(3, "studio/secret");
const FILES: Record<string, string> = {
  "studio/guide/docs/how to.md": "---\ntitle: How to\n---\n\nText",
  "studio/guide/pay.md": "---\nrestricted: true\n---\n\nNumbers",
  "studio/guide/index.md": "See [[docs/how to|this]] and [[gone]].",
  "studio/guide/notes.txt": "Plain",
  "studio/guide/run.sh": "echo",
  "studio/secret/plan.md": "Plan",
};

const ADA = { id: 501, login: "ada-gh" };
// Who GitHub says can open the repositories of "studio".
let readers = [ADA.login];
let signedInAs = ADA;
let given = [GUIDE, SITE, SECRET];
let isDown = false;
let tokenRequests: { authorization: string; body: string }[] = [];
let contentRequests = 0;
let big: Response | undefined;

const answer = (value: unknown, status = 200) =>
  new Response(typeof value === "string" ? value : JSON.stringify(value), {
    status,
  });

const fakeGitHub = (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const path = decodeURIComponent(url.pathname);
  if (isDown) return answer({}, 502);
  if (path === "/login/oauth/access_token")
    return (init?.body as string).includes("good-code")
      ? answer({ access_token: "theirs" })
      : answer({ error: "bad_verification_code" });
  if (path === "/user") return answer(signedInAs);
  const asked = /\/collaborators\/([^/]+)\/permission$/.exec(path)?.[1];
  if (asked)
    return answer({
      permission: readers.includes(asked) ? "read" : "none",
      user: { ...signedInAs, login: asked },
    });
  if (path === "/app") return answer({ slug: "kan-test" });
  if (path === "/user/installations")
    return answer({
      installations: [{ id: INSTALLATION, account: { login: "studio" } }],
    });
  if (path === `/user/installations/${INSTALLATION}/repositories`)
    return answer({ repositories: [GUIDE, SITE] });
  if (path === `/app/installations/${INSTALLATION}/access_tokens`) {
    tokenRequests.push({
      authorization: new Headers(init?.headers).get("authorization") ?? "",
      body: init?.body as string,
    });
    return answer({ token: "installation" }, 201);
  }
  if (path === "/installation/repositories")
    return answer({ repositories: given });
  const [, name = "", kind, rest = ""] =
    /^\/repos\/([^/]+\/[^/]+)\/(contents|commits|git\/trees)\/?(.*)$/.exec(
      path,
    ) ?? [];
  if (kind === "git/trees")
    return answer({
      truncated: false,
      tree: Object.keys(FILES)
        .filter((file) => file.startsWith(`${name}/`))
        .map((file) => ({ type: "blob", path: file.slice(name.length + 1) })),
    });
  if (kind === "commits")
    return answer([
      { commit: { committer: { date: "2026-12-01T10:00:00Z" } } },
    ]);
  if (kind === "contents") {
    contentRequests++;
    if (rest === "big.md" && big) return big;
    const text = FILES[`${name}/${rest}`];
    return text !== undefined && url.searchParams.get("ref") === "main"
      ? answer(text)
      : answer({}, 404);
  }
  return answer({}, 404);
};

let admin: string;
let member: string; // on the board
let stranger: string; // in the workspace, not on the board
let workspace: { id: number; publicId: string };
let other: { id: number; publicId: string };
let boardPublicId: string;
let listPublicId: string;

const first = <T>(rows: T[]) => {
  if (!rows[0]) throw new Error("Expected a row");
  return rows[0];
};

async function addUser(name: string) {
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    name,
    email: `${id}@example.com`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

const addWorkspace = async () =>
  first(
    await db
      .insert(workspaces)
      .values({
        publicId: generateUID(),
        name: "GitHub",
        slug: generateUID(),
        createdBy: admin,
        createdAt: new Date(),
      })
      .returning({ id: workspaces.id, publicId: workspaces.publicId }),
  );

const join = async (
  userId: string,
  workspaceId: number,
  role: "admin" | "member",
) =>
  first(
    await db
      .insert(workspaceMembers)
      .values({
        publicId: generateUID(),
        email: `${userId}@example.com`,
        userId,
        workspaceId,
        createdBy: admin,
        role,
        status: "active",
      })
      .returning({ id: workspaceMembers.id }),
  ).id;

const stateOf = (url: string) =>
  new URL(url).searchParams.get("state") ?? "no state";

const signIn = async (workspacePublicId: string) => {
  const { url } = await github.startSignIn({
    workspacePublicId,
    userId: admin,
    origin: undefined,
  });
  return github.finishSignIn({
    code: "good-code",
    state: stateOf(url),
    userId: admin,
  });
};

const connect = async (
  workspacePublicId: string,
  repositories = [GUIDE.full_name, SITE.full_name],
) => {
  const { results } = await signIn(workspacePublicId);
  return github.connect({
    workspacePublicId,
    ticket: first(results).ticket,
    repositories,
    userId: admin,
  });
};

const link = (name: string, path: string, branch = "main") =>
  `https://github.com/${name}/blob/${branch}/${path}`;
const HOW_TO = link("studio/guide", "docs/how%20to.md");

const addTab = (url = HOW_TO, userId = admin) =>
  github.addToBoard({ boardPublicId, url, userId });

const addCard = async () =>
  (
    await cardService.create({
      title: "Card",
      description: "",
      listPublicId,
      labelPublicIds: [],
      memberPublicIds: [],
      position: "end",
      userId: admin,
      userName: "Ada",
    })
  ).publicId;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "secret-for-tests");
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://kan.example");
  vi.stubEnv("BETTER_AUTH_TRUSTED_ORIGINS", "https://second.example");
  vi.stubEnv("GITHUB_APP_CLIENT_ID", "client");
  vi.stubEnv("GITHUB_APP_CLIENT_SECRET", "client-secret");
  // As it is when kept on one line.
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", privateKey.replace(/\n/g, "\\n"));
  vi.stubGlobal(
    "fetch",
    vi.fn((...args: Parameters<typeof fakeGitHub>) =>
      Promise.resolve(fakeGitHub(...args)),
    ),
  );
  admin = await addUser("Ada");
  member = await addUser("Max");
  stranger = await addUser("Sam");
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  given = [GUIDE, SITE, SECRET];
  readers = [ADA.login];
  signedInAs = ADA;
  isDown = false;
  contentRequests = 0;
  forgetAll();
  workspace = await addWorkspace();
  other = await addWorkspace();
  await join(admin, workspace.id, "admin");
  await join(admin, other.id, "admin");
  const memberId = await join(member, workspace.id, "member");
  await join(stranger, workspace.id, "member");
  ({ publicId: boardPublicId } = await boardService.create({
    name: "Board",
    workspacePublicId: workspace.publicId,
    userId: admin,
    lists: [],
    labels: [],
  }));
  const board = first(
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId)),
  );
  await db.insert(boardMembers).values({
    boardId: board.id,
    workspaceMemberId: memberId,
    role: "member",
  });
  ({ publicId: listPublicId } = await listService.create({
    name: "List",
    boardPublicId,
    userId: admin,
  }));
});

describe("connecting an account", () => {
  it("only lists what the person can open on GitHub", async () => {
    const { results, chooseRepositoriesUrl } = await signIn(workspace.publicId);
    expect(results).toMatchObject([
      {
        account: "studio",
        repositories: ["studio/guide", "studio/site"],
        connectedRepositories: [],
        isConnected: false,
      },
    ]);
    expect(chooseRepositoriesUrl).toMatch(
      /^https:\/\/github\.com\/apps\/kan-test\/installations\/new\?state=/,
    );
    // Nothing is connected until they say so.
    expect(
      await github.getAccounts({
        workspacePublicId: workspace.publicId,
        userId: admin,
      }),
    ).toEqual({ isSetUp: true, results: [] });
  });

  it("keeps the rest of the account out of reach", async () => {
    const { results } = await connect(workspace.publicId);
    expect(first(results).repositories).toEqual([
      "studio/guide",
      "studio/site",
    ]);
    await expect(
      addTab(link("studio/secret", "plan.md")),
    ).rejects.toMatchObject({ response: { code: "not_connected" } });
  });

  it("asks GitHub for nothing but reading, as the app", async () => {
    tokenRequests = [];
    await connect(workspace.publicId);
    await addTab();
    // And to read a file, only in the repository it is in.
    expect(JSON.parse(tokenRequests.at(-1)?.body ?? "")).toMatchObject({
      repository_ids: [GUIDE.id],
    });
    for (const { authorization, body } of tokenRequests) {
      expect(JSON.parse(body)).toMatchObject({
        permissions: { contents: "read" },
      });
      const [header, payload, signature = ""] = authorization
        .replace("Bearer ", "")
        .split(".");
      expect(
        crypto.verify(
          "RSA-SHA256",
          Buffer.from(`${header}.${payload}`),
          publicKey,
          Buffer.from(signature, "base64url"),
        ),
      ).toBe(true);
    }
  });

  it("keeps repositories that weren't chosen out of the workspace", async () => {
    const { results } = await connect(workspace.publicId, ["studio/site"]);
    expect(first(results).repositories).toEqual(["studio/site"]);
    const guide = { response: { code: "not_connected" } };
    await expect(addTab()).rejects.toMatchObject(guide);
    await expect(
      github.searchFiles({
        workspacePublicId: workspace.publicId,
        repository: "studio/guide",
        userId: admin,
      }),
    ).rejects.toMatchObject(guide);
  });

  it("connects nothing by signing in again", async () => {
    await connect(workspace.publicId, ["studio/site"]);
    const { results } = await signIn(workspace.publicId);
    expect(results).toMatchObject([
      {
        repositories: ["studio/guide", "studio/site"],
        connectedRepositories: ["studio/site"],
        isConnected: true,
      },
    ]);
    const accounts = await github.getAccounts({
      workspacePublicId: workspace.publicId,
      userId: admin,
    });
    expect(first(accounts.results).repositories).toEqual(["studio/site"]);
  });

  it("chooses for one workspace at a time", async () => {
    await connect(workspace.publicId, ["studio/guide"]);
    await connect(other.publicId, ["studio/site"]);
    const names = async (workspacePublicId: string) =>
      first(
        (await github.getAccounts({ workspacePublicId, userId: admin }))
          .results,
      ).repositories;
    expect(await names(workspace.publicId)).toEqual(["studio/guide"]);
    expect(await names(other.publicId)).toEqual(["studio/site"]);
  });

  it("stops showing what is no longer chosen, and keeps what others chose", async () => {
    await connect(workspace.publicId);
    const { publicId } = await addTab();
    // Another admin, who can open it, chose this one.
    await db
      .update(githubConnections)
      .set({ repositoryIds: [GUIDE.id, SITE.id, SECRET.id] })
      .where(eq(githubConnections.workspaceId, workspace.id));
    const { results } = await connect(workspace.publicId, ["studio/site"]);
    expect(first(results).repositories).toEqual([
      "studio/secret",
      "studio/site",
    ]);
    expect(
      await github.getFile({ filePublicId: publicId, userId: admin }),
    ).toMatchObject({ status: "not_connected", content: "" });
  });

  it("refuses a repository the person can't open, and connects nothing", async () => {
    for (const repositories of [
      ["studio/secret"],
      ["studio/guide", "studio/secret"],
    ])
      await expect(
        connect(workspace.publicId, repositories),
      ).rejects.toMatchObject({ response: { code: "not_connected" } });
    const accounts = await github.getAccounts({
      workspacePublicId: workspace.publicId,
      userId: admin,
    });
    expect(accounts.results).toEqual([]);
  });

  it("refuses a sign-in that someone else started", async () => {
    await join(stranger, other.id, "admin");
    const { url } = await github.startSignIn({
      workspacePublicId: other.publicId,
      userId: stranger,
      origin: undefined,
    });
    for (const state of [stateOf(url), "made up"])
      await expect(
        github.finishSignIn({ code: "good-code", state, userId: admin }),
      ).rejects.toMatchObject({ response: { code: "sign_in_expired" } });
  });

  it("refuses a used code, and a ticket for another workspace", async () => {
    const { url } = await github.startSignIn({
      workspacePublicId: workspace.publicId,
      userId: admin,
      origin: undefined,
    });
    await expect(
      github.finishSignIn({ code: "used", state: stateOf(url), userId: admin }),
    ).rejects.toMatchObject({ response: { code: "sign_in_expired" } });

    const { results } = await signIn(workspace.publicId);
    await expect(
      github.connect({
        workspacePublicId: other.publicId,
        ticket: first(results).ticket,
        repositories: ["studio/guide"],
        userId: admin,
      }),
    ).rejects.toMatchObject({ response: { code: "sign_in_expired" } });
  });

  it("is for admins only", async () => {
    const who = { workspacePublicId: workspace.publicId, userId: member };
    await expect(github.getAccounts(who)).rejects.toThrow("permission");
    await expect(
      github.startSignIn({ ...who, origin: undefined }),
    ).rejects.toThrow("permission");
    await expect(
      github.searchFiles({ ...who, repository: "studio/guide" }),
    ).rejects.toThrow("permission");
  });

  it("asks which account to use, as people can have more than one", async () => {
    const { url } = await github.startSignIn({
      workspacePublicId: workspace.publicId,
      userId: admin,
      origin: undefined,
    });
    expect(new URL(url).searchParams.get("prompt")).toBe("select_account");
    // Not again right after choosing repositories.
    const next = github.afterGitHub({ state: stateOf(url) });
    expect(new URL(next).searchParams.get("prompt")).toBeNull();
  });

  it("goes back to the address the person left from, if it is ours", async () => {
    const start = async (origin: string) =>
      stateOf(
        (
          await github.startSignIn({
            workspacePublicId: workspace.publicId,
            userId: admin,
            origin,
          })
        ).url,
      );
    const second = await start("https://second.example");
    expect(github.afterGitHub({ code: "c", state: second })).toMatch(
      /^https:\/\/second\.example\/settings\/integrations\?github=c&state=/,
    );
    // From choosing repositories, which says nothing about who it was.
    expect(github.afterGitHub({ state: second })).toMatch(
      /^https:\/\/github\.com\/login\/oauth\/authorize\?/,
    );
    const elsewhere = await start("https://evil.example");
    expect(github.afterGitHub({ code: "c", state: elsewhere })).toMatch(
      /^https:\/\/kan\.example\//,
    );
    expect(github.afterGitHub({ code: "c", state: "made up" })).toBe(
      "https://kan.example/settings/integrations",
    );
  });
});

describe("files", () => {
  beforeEach(async () => {
    await connect(workspace.publicId);
  });

  it("are found by words in their path, if they are text", async () => {
    const search = async (query?: string) =>
      (
        await github.searchFiles({
          workspacePublicId: workspace.publicId,
          repository: "studio/guide",
          query,
          userId: admin,
        })
      ).results;
    expect((await search()).map(({ path }) => path)).toEqual([
      "docs/how to.md",
      "pay.md",
      "index.md",
      "notes.txt",
    ]);
    expect(await search("HOW docs")).toEqual([
      { path: "docs/how to.md", url: HOW_TO },
    ]);
  });

  it("become a tab that everyone on the board can read", async () => {
    const { publicId } = await addTab();
    const { results } = await tabs.getTabs({ boardPublicId, userId: member });
    expect(results[2]).toMatchObject({
      publicId,
      type: "file",
      name: "How to",
    });
    expect(
      await github.getFile({ filePublicId: publicId, userId: member }),
    ).toEqual({
      publicId,
      status: "ok",
      title: "How to",
      header: "title: How to",
      content: "\nText",
      repository: "studio/guide",
      path: "docs/how to.md",
      url: HOW_TO,
      editUrl: HOW_TO.replace("/blob/", "/edit/"),
      updatedAt: "2026-12-01T10:00:00.000Z",
      linkAccess: "sign_in",
      links: [],
    });
    await expect(
      github.getFile({ filePublicId: publicId, userId: stranger }),
    ).rejects.toThrow();
  });

  it("are not pages to write on, copy or show to visitors", async () => {
    const { publicId } = await addTab();
    await expect(
      tabs.getPage({ pagePublicId: publicId, userId: admin }),
    ).rejects.toThrow("not found");
    await expect(
      tabs.savePage({
        pagePublicId: publicId,
        content: "x",
        basedOn: null,
        userId: admin,
      }),
    ).rejects.toThrow("not found");
    await expect(
      tabs.createPage({
        boardPublicId,
        name: "Copy",
        copyOf: publicId,
        userId: admin,
      }),
    ).rejects.toThrow("not found");
    await expect(
      tabs.updateTab({
        boardPublicId,
        tab: publicId,
        isPublic: true,
        userId: admin,
      }),
    ).rejects.toThrow("visitors");
  });

  it("can be removed and brought back like a page", async () => {
    const { publicId } = await addTab();
    const where = { boardPublicId, tab: publicId, userId: admin };
    await tabs.removeTab(where);
    await expect(
      github.getFile({ filePublicId: publicId, userId: admin }),
    ).rejects.toThrow("not found");
    const { results } = await tabs.getRemovedTabs(where);
    expect(results).toMatchObject([
      { type: "file", excerpt: "studio/guide/docs/how to.md" },
    ]);
    await tabs.restoreTab(where);
    expect(
      await github.getFile({ filePublicId: publicId, userId: admin }),
    ).toMatchObject({ status: "ok" });
  });

  it("go along when the board is copied", async () => {
    await addTab();
    const copy = await boardService.create({
      name: "Copy",
      workspacePublicId: workspace.publicId,
      sourceBoardPublicId: boardPublicId,
      userId: admin,
      lists: [],
      labels: [],
    });
    const { results } = await tabs.getTabs({
      boardPublicId: copy.publicId,
      userId: admin,
    });
    const file = results.find(({ type }) => type === "file");
    expect(
      await github.getFile({
        filePublicId: file?.publicId ?? "",
        userId: admin,
      }),
    ).toMatchObject({ status: "ok", content: "\nText" });
  });

  it("stay behind when someone else than an admin copies them to another board", async () => {
    await addTab();
    const cardPublicId = await addCard();
    await github.addToCard({ cardPublicId, url: HOW_TO, userId: admin });
    const copy = await boardService.create({
      name: "Copy",
      workspacePublicId: workspace.publicId,
      sourceBoardPublicId: boardPublicId,
      userId: member,
      lists: [],
      labels: [],
    });
    const { results } = await tabs.getTabs({
      boardPublicId: copy.publicId,
      userId: member,
    });
    expect(results.map(({ type }) => type)).toEqual(["board", "calendar"]);

    const { publicId } = await boardService.create({
      name: "Another",
      workspacePublicId: workspace.publicId,
      userId: member,
      lists: ["To do"],
      labels: [],
    });
    const list = await db.query.lists.findFirst({
      columns: { publicId: true },
      with: { board: { columns: { publicId: true } } },
      orderBy: (table, { desc }) => [desc(table.id)],
    });
    expect(list?.board.publicId).toBe(publicId);
    for (const [userId, count] of [
      [member, 0],
      [admin, 1],
    ] as const) {
      const card = await cardService.duplicate({
        cardPublicId,
        listPublicId: list?.publicId ?? "",
        copyLabels: false,
        copyMembers: false,
        copyChecklists: false,
        userId,
      });
      expect(
        (
          await github.getCardFiles({
            cardPublicId: card.publicId,
            userId: member,
          })
        ).results,
      ).toHaveLength(count);
    }
  });

  it("aren't read on once they are too big", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        sent++;
        controller.enqueue(new Uint8Array(100_000).fill(97));
      },
    });
    big = new Response(endless);
    await expect(addTab(link("studio/guide", "big.md"))).rejects.toMatchObject({
      response: { code: "too_large" },
    });
    expect(sent).toBeLessThan(20);
  });

  it("can't be reached around the repository that was connected", async () => {
    contentRequests = 0;
    for (const path of [
      "a%2F..%2F..%2F..%2Fsecret%2Fcontents%2Fplan.md",
      "..%2F..%2Fsecret%2Fcontents%2Fplan.md",
      "a%2F.%2Fplan.md",
      "a%5C..%5Cplan.md",
    ])
      await expect(
        addTab(`https://github.com/studio/guide/blob/main/${path}`),
      ).rejects.toMatchObject({ response: { code: "not_a_file" } });
    expect(contentRequests).toBe(0);
  });

  it("are only added by an admin", async () => {
    await expect(addTab(HOW_TO, member)).rejects.toThrow();
    const cardPublicId = await addCard();
    await expect(
      github.addToCard({ cardPublicId, url: HOW_TO, userId: member }),
    ).rejects.toThrow("Only an admin");
  });

  it.each([
    ["restricted", link("studio/guide", "pay.md")],
    ["missing", link("studio/guide", "gone.md")],
    ["missing", link("studio/guide", "notes.txt", "old")],
    ["not_text", link("studio/guide", "run.sh")],
    ["not_connected", link("someone/else", "a.md")],
    ["not_a_file", "https://github.com/studio/guide"],
    ["not_a_file", "https://example.com/studio/guide/blob/main/a.md"],
    ["not_a_file", "hello"],
  ])("are refused as %s", async (code, url) => {
    await expect(addTab(url)).rejects.toMatchObject({ response: { code } });
  });

  it("stop showing once they are marked as restricted", async () => {
    const { publicId } = await addTab();
    const path = "studio/guide/docs/how to.md";
    const before = FILES[path] ?? "";
    FILES[path] = before.replace("---\n", "---\nrestricted: true\n");
    forgetAll();
    const file = await github.getFile({
      filePublicId: publicId,
      userId: admin,
    });
    FILES[path] = before;
    expect(file).toMatchObject({
      status: "restricted",
      title: "how to.md",
      header: "",
      content: "",
    });
  });

  it("stop showing when the account is disconnected, and come back", async () => {
    const { publicId } = await addTab();
    const where = { workspacePublicId: workspace.publicId, userId: admin };
    const status = async () =>
      (await github.getFile({ filePublicId: publicId, userId: admin })).status;
    const { results } = await github.getAccounts(where);
    await github.disconnect({
      ...where,
      connectionPublicId: first(results).publicId,
    });
    expect(await status()).toBe("not_connected");
    await connect(workspace.publicId);
    expect(await status()).toBe("ok");
    // The repository was taken out on GitHub.
    given = [SITE];
    forgetAll();
    expect(await status()).toBe("not_connected");
  });

  it("don't show in another workspace", async () => {
    const { publicId } = await addTab();
    await db
      .update(boards)
      .set({ workspaceId: other.id })
      .where(eq(boards.publicId, boardPublicId));
    expect(
      await github.getFile({ filePublicId: publicId, userId: admin }),
    ).toMatchObject({ status: "not_connected", content: "" });
    await expect(addTab()).rejects.toMatchObject({
      response: { code: "not_connected" },
    });
  });

  it("are read once by those who open them at the same time", async () => {
    const { publicId } = await addTab();
    forgetAll();
    contentRequests = 0;
    const read = () =>
      github.getFile({ filePublicId: publicId, userId: admin });
    await Promise.all([read(), read(), read()]);
    await read();
    expect(contentRequests).toBe(1);
  });

  it("say so when GitHub doesn't answer", async () => {
    const { publicId } = await addTab();
    forgetAll();
    isDown = true;
    expect(
      await github.getFile({ filePublicId: publicId, userId: admin }),
    ).toMatchObject({ status: "unavailable", content: "" });
    await expect(addTab()).rejects.toThrow();
  });

  it("are shown on a card, and on its copy", async () => {
    const cardPublicId = await addCard();
    const { publicId } = await github.addToCard({
      cardPublicId,
      url: HOW_TO,
      userId: admin,
    });
    const files = async (card: string, userId = member) =>
      (await github.getCardFiles({ cardPublicId: card, userId })).results;
    expect(await files(cardPublicId)).toEqual([
      { publicId, repository: "studio/guide", path: "docs/how to.md" },
    ]);
    expect(
      await github.getFile({ filePublicId: publicId, userId: member }),
    ).toMatchObject({ status: "ok" });
    await expect(files(cardPublicId, stranger)).rejects.toThrow();

    const copy = await cardService.duplicate({
      cardPublicId,
      listPublicId,
      copyLabels: false,
      copyMembers: false,
      copyChecklists: false,
      userId: admin,
    });
    expect(await files(copy.publicId)).toHaveLength(1);

    await github.removeFromCard({
      cardPublicId,
      filePublicId: publicId,
      userId: member,
    });
    expect(await files(cardPublicId)).toEqual([]);
    expect(await files(copy.publicId)).toHaveLength(1);
  });
});

it("keeps files off a public board, also for a card", async () => {
  await connect(workspace.publicId);
  const cardPublicId = await addCard();
  const onCard = await github.addToCard({
    cardPublicId,
    url: HOW_TO,
    userId: admin,
  });
  const onBoard = await addTab();
  await db
    .update(boards)
    .set({ visibility: "public" })
    .where(eq(boards.publicId, boardPublicId));
  const outsider = await addUser("Olga");
  for (const { publicId } of [onCard, onBoard])
    await expect(
      github.getFile({ filePublicId: publicId, userId: outsider }),
    ).rejects.toThrow();
  await expect(
    github.getCardFiles({ cardPublicId, userId: outsider }),
  ).rejects.toThrow();
  const card = await cardService.byId({ cardPublicId });
  expect(JSON.stringify(card)).not.toContain("how to.md");
});

describe("links in a file", () => {
  const MAX = { id: 502, login: "max-gh" };
  let filePublicId: string;
  const seenBy = async (userId: string) => {
    const { linkAccess, links } = await github.getFile({
      filePublicId,
      userId,
    });
    return { linkAccess, links };
  };
  const startAs = (userId: string, path: string, origin?: string) =>
    stateOf(github.startReaderSignIn({ userId, path, origin }).url);

  beforeEach(async () => {
    await db.delete(githubUsers);
    await connect(workspace.publicId);
    ({ publicId: filePublicId } = await addTab(
      link("studio/guide", "index.md"),
    ));
  });

  it("go to the files there are, for who connected the repository", async () => {
    expect(await seenBy(admin)).toEqual({
      linkAccess: "ok",
      links: [{ target: "docs/how to", url: HOW_TO }],
    });
  });

  it("only open for someone GitHub lets in", async () => {
    expect(await seenBy(member)).toEqual({ linkAccess: "sign_in", links: [] });

    signedInAs = MAX;
    const state = startAs(member, "/boards/a?view=b");
    expect(github.afterGitHub({ code: "good-code", state })).toMatch(
      /^https:\/\/kan\.example\/api\/v1\/github\/account\?code=good-code&state=/,
    );
    expect(
      await github.finishReaderSignIn({
        code: "good-code",
        state,
        userId: member,
      }),
    ).toBe("https://kan.example/boards/a?view=b");
    expect(await seenBy(member)).toEqual({
      linkAccess: "no_access",
      links: [],
    });

    readers = [MAX.login];
    forgetAll();
    expect((await seenBy(member)).linkAccess).toBe("ok");
    // The name is someone else's now.
    signedInAs = { ...MAX, id: 999 };
    forgetAll();
    expect((await seenBy(member)).linkAccess).toBe("no_access");
  });

  it("can be opened by anyone if the repository is public", async () => {
    given = [{ ...GUIDE, private: false }];
    forgetAll();
    expect((await seenBy(member)).linkAccess).toBe("ok");
  });

  it("give nobody another person's account", async () => {
    const state = startAs(admin, "/boards/a");
    expect(
      await github.finishReaderSignIn({
        code: "good-code",
        state,
        userId: member,
      }),
    ).toBe("https://kan.example");
    expect((await seenBy(member)).linkAccess).toBe("sign_in");
    // Nor can it be used to connect a repository.
    await expect(
      github.finishSignIn({ code: "good-code", state, userId: admin }),
    ).rejects.toMatchObject({ response: { code: "sign_in_expired" } });
  });

  it("bring the person back to one of our own pages", async () => {
    const back = (path: string, origin?: string) =>
      github.afterGitHub({ state: startAs(member, path, origin) });
    expect(back("/boards/a", "https://second.example")).toBe(
      "https://second.example/boards/a",
    );
    for (const path of ["//evil.example", "https://evil.example/a", "\\\\evil"])
      expect(back(path)).toBe("https://kan.example");
    // A sign-in GitHub didn't accept changes nothing.
    expect(
      await github.finishReaderSignIn({
        code: "bad",
        state: startAs(member, "/boards/a"),
        userId: member,
      }),
    ).toBe("https://kan.example/boards/a");
    expect((await seenBy(member)).linkAccess).toBe("sign_in");
  });
});
