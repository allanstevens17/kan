import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { parentPageSchema } from "../../board-tab/dto/board-tab.dto.js";

export const gitHubFileStatuses = [
  "ok",
  // Its header says it may not be shown.
  "restricted",
  // Moved, renamed or deleted, or its branch was.
  "missing",
  // The workspace can't read the repository, or no longer.
  "not_connected",
  "too_large",
  // GitHub didn't answer. Worth trying again.
  "unavailable",
] as const;
export type GitHubFileStatus = (typeof gitHubFileStatuses)[number];

export const gitHubLinkAccess = [
  "ok",
  // Nobody knows yet who this person is on GitHub.
  "sign_in",
  // None of the accounts they signed in with can open the repository.
  "no_access",
  // It couldn't be found out.
  "unavailable",
] as const;
export type GitHubLinkAccess = (typeof gitHubLinkAccess)[number];

const repositoryNames = z
  .array(z.string())
  .describe("As on GitHub: owner/name.");

export class GitHubAccountsDto extends createZodDto(
  z.object({
    isSetUp: z
      .boolean()
      .describe("Whether this server has what it needs to ask GitHub."),
    results: z.array(
      z.object({
        publicId: z.string(),
        account: z.string(),
        repositories: repositoryNames
          .nullable()
          .describe("Null when GitHub won't let Kan in, or didn't answer."),
      }),
    ),
  }),
) {}

export class GitHubLinkDto extends createZodDto(
  z.object({ url: z.string().describe("Where to send the browser.") }),
) {}

export class GitHubReaderSignInDto extends createZodDto(
  z.object({
    path: z.string().max(2000).describe("The page to come back to."),
  }),
) {}

export class GitHubSignInDto extends createZodDto(
  z.object({ code: z.string().max(500), state: z.string().max(5000) }),
) {}

export class GitHubSignedInDto extends createZodDto(
  z.object({
    workspacePublicId: z.string(),
    chooseRepositoriesUrl: z.string(),
    results: z
      .array(
        z.object({
          account: z.string(),
          repositories: repositoryNames,
          connectedRepositories: repositoryNames.describe(
            "Those of them the workspace may show files from now.",
          ),
          isConnected: z.boolean(),
          ticket: z
            .string()
            .describe("Proof of having signed in. Good for an hour."),
        }),
      )
      .describe("The accounts this person can connect."),
  }),
) {}

export class ConnectGitHubDto extends createZodDto(
  z.object({
    ticket: z.string().max(200_000),
    repositories: z
      .array(z.string().max(255))
      .min(1)
      .describe(
        "The ones to show files from, as owner/name. The account's others that this person can open no longer are.",
      ),
  }),
) {}

export class GitHubFilesQueryDto extends createZodDto(
  z.object({
    repository: z.string().max(255).describe("owner/name"),
    query: z
      .string()
      .max(200)
      .optional()
      .describe("Words in the file's path, in any order."),
  }),
) {}

export class GitHubFilesDto extends createZodDto(
  z.object({
    results: z.array(z.object({ path: z.string(), url: z.string() })),
    hasMore: z
      .boolean()
      .describe("Whether there are files that aren't listed here."),
  }),
) {}

export class AddGitHubFileDto extends createZodDto(
  z.object({
    url: z
      .string()
      .max(2000)
      .describe("The file's address on GitHub, as the browser shows it."),
  }),
) {}

export class AddGitHubPageDto extends createZodDto(
  AddGitHubFileDto.schema.extend({ parentPage: parentPageSchema.optional() }),
) {}

export class GitHubFileDto extends createZodDto(
  z.object({
    publicId: z.string(),
    status: z.enum(gitHubFileStatuses),
    title: z.string(),
    repository: z.string(),
    path: z.string(),
    url: z.string().describe("The file on GitHub."),
    editUrl: z.string().describe("Where to change it on GitHub."),
    updatedAt: z.iso.datetime().nullable(),
    header: z
      .string()
      .describe("What is between the dashes at the top of it, without them."),
    content: z
      .string()
      .describe("The rest of it. Empty unless the status is ok."),
    linkAccess: z
      .enum(gitHubLinkAccess)
      .describe("Whether this person can open the repository on GitHub."),
    links: z
      .array(z.object({ target: z.string(), url: z.string() }))
      .describe(
        "Where the [[links]] in it go, for those who can open them. Without the ones to no file.",
      ),
  }),
) {}

export class CardGitHubFilesDto extends createZodDto(
  z.object({
    results: z
      .array(
        z.object({
          publicId: z.string(),
          repository: z.string(),
          path: z.string(),
        }),
      )
      .describe("In the order they were added."),
  }),
) {}
