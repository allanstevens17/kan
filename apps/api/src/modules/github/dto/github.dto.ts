import { createZodDto } from "nestjs-zod";
import { z } from "zod";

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
  z.object({ ticket: z.string().max(100_000) }),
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
