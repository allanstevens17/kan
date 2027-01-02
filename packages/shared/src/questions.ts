// Fork addition: questions on a page, for people to answer.

export const questionKinds = ["choose", "approve", "write", "do"] as const;
export type QuestionKind = (typeof questionKinds)[number];

/** What a "write" question takes. */
export const questionInputs = ["text", "number", "date"] as const;
export type QuestionInput = (typeof questionInputs)[number];

/** "back" is with whoever asked, to be asked better. */
export const questionStatuses = [
  "open",
  "back",
  "answered",
  "withdrawn",
] as const;
export type QuestionStatus = (typeof questionStatuses)[number];

export const sendBackReasons = [
  "more_info",
  "wrong_question",
  "you_decide",
  "already_answered",
  "stuck",
] as const;
export type SendBackReason = (typeof sendBackReasons)[number];

export const questionEventTypes = [
  "asked",
  "revised",
  "answered",
  "sent_back",
  "passed_on",
  "comment",
  // By whoever asked: what they take the answer to mean.
  "understood",
  // By whoever asked, after they were told to decide for themselves.
  "decided",
  "withdrawn",
] as const;
export type QuestionEventType = (typeof questionEventTypes)[number];

/** To an approval: yes, yes once it is changed, or no. */
export const approvalOutcomes = ["approved", "changes", "declined"] as const;
export type ApprovalOutcome = (typeof approvalOutcomes)[number];

export interface QuestionOption {
  label: string;
  note?: string;
  image?: string;
  isSuggested?: boolean;
}

/** What someone wrote with it is the text of the event it is on. */
export interface QuestionAnswer {
  /** As the options were worded then. */
  choices?: string[];
  /** A number or a date. */
  value?: string;
  outcome?: ApprovalOutcome | "done";
  /** Files on the page that came with it, by name as it was then. */
  attachments?: { publicId: string; name: string }[];
}

/** Sent back this often, it can only come back as an open question. */
export const MAX_SEND_BACKS = 2;

/** Whether a question of this kind can be sent back for that reason. */
export const canSendBackFor = (kind: QuestionKind, reason: SendBackReason) => {
  // Nobody may be told to approve something for themselves.
  if (reason === "you_decide") return kind === "choose" || kind === "write";
  if (reason === "stuck") return kind === "do";
  return true;
};

const everyBlock = () =>
  /^ {0,3}```question[ \t]*\r?\n[ \t]*([a-z0-9]{12})[ \t]*\r?\n {0,3}```[ \t]*$/gm;

/** How a question stands in a page's markdown. */
export const questionBlock = (publicId: string) =>
  `\`\`\`question\n${publicId}\n\`\`\``;

export const questionIdsIn = (markdown: string) => [
  ...new Set(
    [...markdown.matchAll(everyBlock())].flatMap(([, publicId]) =>
      publicId ? [publicId] : [],
    ),
  ),
];

export const withoutQuestions = (markdown: string) =>
  everyBlock().test(markdown)
    ? markdown
        .replace(everyBlock(), "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : markdown;

/**
 * The page with a question on it: right under the heading, or after the
 * paragraph, table or list, that has `after` in it. At the end without one.
 * Null if nothing has it.
 */
export function withQuestion(
  markdown: string,
  publicId: string,
  after?: string,
): string | null {
  const block = questionBlock(publicId);
  const wanted = after?.trim();
  if (!wanted) return [markdown.trimEnd(), block].filter(Boolean).join("\n\n");

  const lines = markdown.split("\n");
  const plain = (line: string) =>
    line.replace(/[*_`\\]+/g, "").replace(/\s+/g, " ");
  const found = lines.findIndex(
    (line) => line.includes(wanted) || plain(line).includes(plain(wanted)),
  );
  if (found < 0) return null;

  const isFence = (line: string) => /^\s*(```|~~~)/.test(line);
  let inFence =
    lines.slice(0, found + 1).filter((line) => isFence(line)).length % 2 === 1;
  let end = found;
  if (!/^#{1,6}\s/.test(lines[found] ?? "") || inFence)
    while (end + 1 < lines.length) {
      const next = lines[end + 1] ?? "";
      if (!inFence && !next.trim()) break;
      if (isFence(next)) inFence = !inFence;
      end++;
    }
  return [
    lines.slice(0, end + 1).join("\n"),
    block,
    lines
      .slice(end + 1)
      .join("\n")
      .replace(/^\s*\n/, "")
      .replace(/^\n+/, ""),
  ]
    .filter(Boolean)
    .join("\n\n");
}
