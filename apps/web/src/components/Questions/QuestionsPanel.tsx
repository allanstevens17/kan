import Link from "next/link";
import { t } from "@lingui/core/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";

import { useGetDecisions } from "@kan/api-client/hooks";

import type { Question } from "./questionText";
import { useDebounce } from "~/hooks/useDebounce";
import { useLocalisation } from "~/hooks/useLocalisation";
import { pageUrl } from "~/utils/pageUrl";
import { useQuestionsOnPage } from "./QuestionsContext";
import {
  answerText,
  askerOf,
  isWaitingForYou,
  isWithAsker,
  nameOf,
  peopleText,
  showDay,
} from "./questionText";

const mutedClass = "text-xs text-light-900 dark:text-dark-900";
const rowClass =
  "block w-full rounded-md px-3 py-2 text-left text-[13px] text-neutral-900 outline-hidden hover:bg-light-200 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-1000 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700";

function Row({ question }: { question: Omit<Question, "isOnPage"> }) {
  const { dateLocale } = useLocalisation();
  const { answer, status } = question;
  const asker = askerOf(question);
  const people = peopleText(question).join(", ");
  return (
    <>
      <span className="block break-words">{question.title}</span>
      {answer && (
        <span className="line-clamp-2 block font-medium break-words">
          {answerText(answer, dateLocale)}
        </span>
      )}
      <span className={`${mutedClass} block truncate`}>
        {answer
          ? `${nameOf(answer.by)}, ${showDay(answer.at, dateLocale)}`
          : status === "back"
            ? t`Back with ${asker}`
            : t`${asker} asks ${people}`}
      </span>
    </>
  );
}

/** Fork addition. The questions on a page, and what was decided elsewhere. */
export default function QuestionsPanel({
  idsInText,
  onOpen,
}: {
  /** In the order they are on the page. */
  idsInText: string[];
  /** Brings one into view. */
  onOpen: (questionPublicId: string) => void;
}) {
  const page = useQuestionsOnPage();
  const [search, setSearch] = useState("");
  const [q] = useDebounce(search.trim(), 300);
  const { data: decisions } = useGetDecisions(
    page?.board.workspace.publicId ?? "",
    { q },
    {
      query: {
        enabled: !!page && !!q,
        select: (res) => res.data.results,
        placeholderData: keepPreviousData,
      },
    },
  );
  const here = idsInText.flatMap(
    (id) => page?.questions?.find(({ publicId }) => publicId === id) ?? [],
  );
  const groups = [
    { label: t`Waiting for you`, questions: here.filter(isWaitingForYou) },
    {
      label: t`Waiting for others`,
      questions: here.filter(
        (question) =>
          isWithAsker(question) ||
          (question.status === "open" && !isWaitingForYou(question)),
      ),
    },
    {
      label: t`Decided`,
      questions: here.filter(
        (question) => question.status === "answered" && !isWithAsker(question),
      ),
    },
  ].filter(({ questions }) => questions.length);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
      <div className="px-3 pt-1 pb-3">
        <input
          type="search"
          aria-label={t`Search decisions in this workspace`}
          placeholder={t`Search decisions in this workspace`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="block w-full rounded-md border-0 bg-transparent px-3 py-1.5 text-[13px] text-neutral-900 ring-1 ring-light-600 ring-inset placeholder:text-light-800 focus:ring-2 focus:ring-light-700 dark:text-dark-1000 dark:ring-dark-600 dark:placeholder:text-dark-800 dark:focus:ring-dark-700"
        />
      </div>
      {search.trim() ? (
        <>
          {decisions?.length === 0 && (
            <p className={`${mutedClass} px-3 text-sm`}>
              {t`Nothing like that was decided yet.`}
            </p>
          )}
          {decisions?.map((question) => {
            const { publicId, page: on } = question;
            return (
              <Link
                key={publicId}
                href={pageUrl(
                  {
                    publicId: on.publicId,
                    boardPublicId: on.board.publicId,
                    isInPages: on.board.isPagesArea,
                  },
                  `#question-${publicId}`,
                )}
                className={rowClass}
              >
                <Row question={question} />
                <span className={`${mutedClass} block truncate`}>
                  {`${on.board.isPagesArea ? t`Pages` : on.board.name} / ${on.name}`}
                </span>
              </Link>
            );
          })}
        </>
      ) : (
        <>
          {page?.questions && !groups.length && (
            <p className={`${mutedClass} px-3 text-sm`}>
              {t`No questions on this page. Type / in the text to ask one.`}
            </p>
          )}
          {groups.map(({ label, questions }) => (
            <section key={label} aria-label={label} className="pb-3">
              <h3 className={`${mutedClass} px-3 pb-1 font-semibold`}>
                {label}
              </h3>
              {questions.map((question) => (
                <button
                  key={question.publicId}
                  type="button"
                  onClick={() => onOpen(question.publicId)}
                  className={rowClass}
                >
                  <Row question={question} />
                </button>
              ))}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
