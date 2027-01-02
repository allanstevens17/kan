// Fork addition: how questions, and what came of them, read.
import type { Locale } from "date-fns";
import { t } from "@lingui/core/macro";
import { format, parseISO } from "date-fns";

import type { PageQuestionsDtoOutputResultsItem } from "@kan/api-client/hooks";

import { actorName } from "~/utils/agents";

export type Question = PageQuestionsDtoOutputResultsItem;
export type QuestionEvent = Question["events"][number];
/** One somebody is writing has no picture to load yet. */
export type QuestionOption = Omit<Question["options"][number], "imageUrl"> &
  Partial<Pick<Question["options"][number], "imageUrl">>;
type Actor = Question["askedBy"];
type Answer = Pick<
  NonNullable<Question["answer"]>,
  "choices" | "value" | "outcome" | "text" | "attachments"
>;
export type SendBackReason = NonNullable<Question["sentBack"]>["reason"];

export const nameOf = (actor: Actor) =>
  actor ? actorName(actor.name ?? t`Someone`, actor.agent) : t`Someone`;

/** Who asked, without whose agent it is. */
export const askerOf = ({ askedBy }: Pick<Question, "askedBy">) =>
  askedBy?.agent?.name ?? nameOf(askedBy);

export const showDay = (day: string, locale?: Locale) =>
  format(parseISO(day), "PP", { locale });

export const today = () => format(new Date(), "yyyy-MM-dd");

export const isForYou = ({ people }: Pick<Question, "people">) =>
  people.some(({ isYou }) => isYou);

/** Whether someone is waiting for you now. */
export const isWaitingForYou = (
  question: Pick<Question, "people" | "status" | "laterUntil">,
) =>
  question.status === "open" &&
  isForYou(question) &&
  !(question.laterUntil && question.laterUntil > today());

/** Whether whoever asked has to do something before it goes on. */
export const isWithAsker = ({
  status,
  answer,
}: Pick<Question, "status" | "answer">) =>
  status === "back" || (status === "answered" && answer?.outcome === "changes");

export const peopleText = ({ people }: Pick<Question, "people">) =>
  people.map(({ name, isYou }) => (isYou ? t`you` : name || t`Someone`));

export const reasonText = (reason: SendBackReason) =>
  ({
    more_info: t`I need to know more`,
    wrong_question: t`Wrong question`,
    you_decide: t`You decide`,
    already_answered: t`Already answered`,
    stuck: t`I'm stuck`,
  })[reason];

/** The answer without what was written with it. */
export const verdict = (
  { choices, value, outcome }: Omit<Answer, "text" | "attachments">,
  locale?: Locale,
) => {
  if (choices.length) return choices.join(", ");
  if (value)
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? showDay(value, locale) : value;
  if (!outcome) return "";
  return {
    approved: t`Approved`,
    changes: t`Change it first`,
    declined: t`Not approved`,
    done: t`Done`,
  }[outcome];
};

export const answerText = (answer: Answer, locale?: Locale) =>
  [
    verdict(answer, locale),
    answer.text,
    ...answer.attachments.map(({ name }) => name),
  ]
    .filter(Boolean)
    .join(" · ");

/** What a change to the question replaced, if anything that can be shown. */
export const whatChanged = (question: Question) => {
  const event = question.events.filter(({ type }) => type === "revised").at(-1);
  if (!event?.asked || question.status !== "open") return null;
  const { title, content, options } = event.asked;
  const now = question.options.map(({ label }) => label);
  const before = {
    title: title === question.title ? null : title,
    content: content === question.content ? null : content || null,
    options:
      options.join("\n") === now.join("\n") || !options.length ? null : options,
  };
  return before.title || before.content || before.options ? before : null;
};
