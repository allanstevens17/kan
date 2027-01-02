import { t } from "@lingui/core/macro";
import { addDays, format, formatDistanceToNow, nextMonday } from "date-fns";
import { useEffect, useId, useRef, useState } from "react";
import {
  HiArrowUturnLeft,
  HiCheck,
  HiChevronDown,
  HiEllipsisHorizontal,
  HiOutlineChatBubbleLeft,
  HiOutlineClock,
  HiOutlinePaperClip,
  HiOutlinePencil,
  HiOutlineTrash,
  HiQuestionMarkCircle,
  HiXMark,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { RespondToQuestionDtoResponse } from "@kan/api-client/hooks";

import type { Question, QuestionEvent, SendBackReason } from "./questionText";
import type { MenuEntry } from "~/components/MenuEntries";
import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePageAttachments } from "~/hooks/usePageAttachments";
import { usePermissions } from "~/hooks/usePermissions";
import { useUploads } from "~/hooks/useUploads";
import { usePopup } from "~/providers/popup";
import { useBoardAssignableMembers } from "~/views/card/components/memberOptions";
import { AnswerFiles, ChosenFiles } from "./AnswerFiles";
import { useQuestionActions, useQuestionsOnPage } from "./QuestionsContext";
import {
  askerOf,
  isForYou,
  nameOf,
  peopleText,
  reasonText,
  showDay,
  today,
  verdict,
  whatChanged,
} from "./questionText";

const mutedClass = "text-xs text-light-900 dark:text-dark-900";
const fieldClass =
  "block w-full rounded-md border-0 bg-light-50 px-3 py-2 text-sm text-neutral-900 ring-1 ring-light-600 ring-inset placeholder:text-light-800 focus:ring-2 focus:ring-light-700 focus:outline-hidden dark:bg-dark-100 dark:text-dark-1000 dark:ring-dark-600 dark:placeholder:text-dark-800 dark:focus:ring-dark-700";
const quietButtonClass =
  "flex h-8 w-auto items-center gap-1 rounded-md px-2 text-xs font-medium text-light-950 hover:bg-light-300 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-950 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700";
const boxClass =
  "not-prose my-4 rounded-lg border border-light-400 bg-light-100 text-left text-sm text-neutral-900 dark:border-dark-400 dark:bg-dark-200 dark:text-dark-1000";

const OTHER = -1;

function useSay() {
  const { showPopup } = usePopup();
  return (error: unknown) =>
    showPopup({
      header: t`Unable to save`,
      message:
        error instanceof Error && error.message
          ? error.message
          : t`Please try again.`,
      icon: "error",
    });
}

/** What someone reads and does to answer. */
function AnswerForm({
  question,
  pagePublicId,
  board,
  onDone,
}: {
  question: Question;
  pagePublicId: string;
  board: Parameters<typeof useBoardAssignableMembers>[0];
  onDone: () => void;
}) {
  const id = useId();
  const say = useSay();
  const { respond } = useQuestionActions(pagePublicId);
  const members = useBoardAssignableMembers(board) ?? [];
  const given = question.answer;
  const [text, setText] = useState(given?.text ?? "");
  const [value, setValue] = useState(given?.value ?? "");
  const [chosen, setChosen] = useState<number[]>(() => {
    if (!given) return [];
    const places = question.options.flatMap(({ label }, place) =>
      given.choices.includes(label) ? [place] : [],
    );
    return places.length || question.kind !== "choose" ? places : [OTHER];
  });
  // Chosen now, or on the page already, from before or from a try that failed.
  const [files, setFiles] = useState<
    (File | { publicId: string; name: string })[]
  >(() => given?.attachments ?? []);
  const fileInput = useRef<HTMLInputElement>(null);
  const { reload } = usePageAttachments(pagePublicId);
  const { upload, uploading } = useUploads(
    `/questions/${encodeURIComponent(question.publicId)}/attachments`,
    reload,
  );
  const [hint, setHint] = useState<string | null>(null);
  const focusText = () => document.getElementById(`${id}-text`)?.focus();
  const { kind, options, isMultiple, input } = question;
  const isOther = chosen.includes(OTHER);
  const isOpen = question.status === "open";

  const needText = (why: string) => {
    setHint(why);
    focusText();
  };
  const send = (response: RespondToQuestionDtoResponse) => {
    setHint(null);
    respond.mutate(
      {
        questionPublicId: question.publicId,
        data: { revision: question.revision, response },
      },
      { onSuccess: onDone, onError: say },
    );
  };
  const note = text.trim();

  /** Puts the files on the page first. One that fails holds the answer back. */
  const answer = async (
    response: Omit<
      Extract<RespondToQuestionDtoResponse, { type: "answer" }>,
      "type" | "text" | "attachments"
    >,
  ) => {
    setHint(null);
    const ready: { publicId: string; name: string }[] = [];
    for (const [place, file] of files.entries()) {
      if (!(file instanceof File)) {
        ready.push(file);
        continue;
      }
      const [publicId] = await upload([file]);
      if (!publicId) return setFiles([...ready, ...files.slice(place)]);
      ready.push({ publicId, name: file.name });
    }
    setFiles(ready);
    send({
      type: "answer",
      ...response,
      text: note,
      attachments: ready.map(({ publicId }) => publicId),
    });
  };

  const answerChoice = () => {
    const choices = chosen.filter((place) => place !== OTHER);
    if (!choices.length && !note && !files.length)
      return isOther
        ? needText(t`Write your own answer.`)
        : setHint(t`Choose one, or write your own answer.`);
    void answer({ choices });
  };
  const answerWritten = () => {
    const wanted = input !== "text" && value.trim();
    if (!wanted && !note && !files.length)
      return setHint(t`Write an answer first.`);
    void answer({ value: wanted ? value.trim() : undefined });
  };
  const sendBack = (reason: SendBackReason) =>
    reason === "stuck" && !note
      ? needText(t`Write what you are stuck on.`)
      : send({ type: "send_back", reason, text: note });

  const toggle = (place: number) => {
    setHint(null);
    setChosen((now) =>
      !isMultiple
        ? [place]
        : now.includes(place)
          ? now.filter((other) => other !== place)
          : [...now, place],
    );
    if (place === OTHER) focusText();
  };

  const reasons: SendBackReason[] =
    kind === "do"
      ? ["more_info", "already_answered"]
      : kind === "approve"
        ? ["more_info", "wrong_question", "already_answered"]
        : ["more_info", "wrong_question", "you_decide", "already_answered"];
  const others = members.filter(
    (member) =>
      member.status === "active" &&
      member.user?.id &&
      !question.people.some(
        ({ isYou, name }) => isYou && name === member.user?.name,
      ),
  );
  const until = (date: Date) =>
    send({ type: "later", until: format(date, "yyyy-MM-dd") });

  const option = (
    place: number,
    { label, note, image, isSuggested }: Question["options"][number],
  ) => (
    <label
      key={place}
      className={twMerge(
        "flex cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2 hover:bg-light-200 dark:hover:bg-dark-300",
        chosen.includes(place) && "bg-light-200 dark:bg-dark-300",
      )}
    >
      <input
        type={isMultiple ? "checkbox" : "radio"}
        name={id}
        checked={chosen.includes(place)}
        onChange={() => toggle(place)}
        className={twMerge(
          "mt-0.5 h-4 w-4 shrink-0 cursor-pointer border-light-700 bg-transparent text-indigo-600 focus:ring-2 focus:ring-light-700 focus:ring-offset-0 dark:border-dark-700",
          isMultiple && "rounded",
        )}
      />
      <span className="min-w-0 flex-1">
        {label}
        {isSuggested && (
          <span className="ml-2 rounded bg-light-300 px-1.5 py-0.5 text-[11px] font-medium text-light-1000 dark:bg-dark-400 dark:text-dark-1000">
            {t`Suggested`}
          </span>
        )}
        {note && <span className={twMerge(mutedClass, "block")}>{note}</span>}
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={label}
            className="mt-2 max-h-72 max-w-full rounded-md"
          />
        )}
      </span>
    </label>
  );

  return (
    <fieldset
      disabled={respond.isPending || uploading.length > 0}
      className="mt-3 min-w-0"
    >
      <legend className="sr-only">{question.title}</legend>
      {kind === "choose" && (
        <div className="-mx-2.5 space-y-0.5">
          {options.map((item, place) => option(place, item))}
          {option(OTHER, { label: t`Something else` })}
        </div>
      )}
      {kind === "write" && input !== "text" && (
        <input
          type={input === "date" ? "date" : "text"}
          inputMode={input === "number" ? "decimal" : undefined}
          aria-label={t`Your answer`}
          value={value}
          onChange={(event) => {
            setHint(null);
            setValue(event.target.value);
          }}
          className={twMerge(fieldClass, "max-w-52")}
        />
      )}
      <textarea
        id={`${id}-text`}
        rows={kind === "write" && input === "text" ? 3 : 1}
        value={text}
        onChange={(event) => {
          setHint(null);
          setText(event.target.value);
        }}
        aria-label={
          isOther || (kind === "write" && input === "text")
            ? t`Your answer`
            : t`Comment`
        }
        placeholder={
          isOther || (kind === "write" && input === "text")
            ? t`Write your answer`
            : t`Add a comment (optional)`
        }
        className={twMerge(fieldClass, "mt-2 field-sizing-content resize-y")}
      />
      <ChosenFiles
        names={files.map(({ name }) => name)}
        onRemove={(place) =>
          setFiles(files.filter((_, other) => other !== place))
        }
      />
      <div className="mt-1.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className={twMerge(quietButtonClass, "-ml-2")}
        >
          <HiOutlinePaperClip className="h-4 w-4" aria-hidden="true" />
          {t`Attach files`}
        </button>
        {uploading.length > 0 && (
          <span className={mutedClass}>{t`Uploading...`}</span>
        )}
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            setHint(null);
            setFiles([...files, ...Array.from(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
      </div>
      <p
        role="alert"
        className="min-h-5 pt-1 text-xs text-red-600 dark:text-red-400"
      >
        {hint}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {kind === "approve" ? (
          <>
            <Button
              size="sm"
              type="button"
              onClick={() => void answer({ outcome: "approved" })}
            >
              {t`Approve`}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="secondary"
              onClick={() =>
                note
                  ? void answer({ outcome: "changes" })
                  : needText(t`Write what has to change.`)
              }
            >
              {t`Change it first`}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="secondary"
              onClick={() => void answer({ outcome: "declined" })}
            >
              {t`No`}
            </Button>
          </>
        ) : kind === "do" ? (
          <>
            <Button size="sm" type="button" onClick={() => void answer({})}>
              {t`It's done`}
            </Button>
            {isOpen && (
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() => sendBack("stuck")}
              >
                {t`I'm stuck`}
              </Button>
            )}
          </>
        ) : (
          <Button
            size="sm"
            type="button"
            onClick={kind === "choose" ? answerChoice : answerWritten}
          >
            {t`Send answer`}
          </Button>
        )}
        {isOpen && (
          <span className="ml-auto flex flex-wrap items-center">
            <Dropdown
              ariaLabel={t`Send back`}
              buttonClassName={quietButtonClass}
              items={reasons.map((reason) => ({
                label: reasonText(reason),
                action: () => sendBack(reason),
              }))}
            >
              {t`Send back`}
              <HiChevronDown className="h-3 w-3" aria-hidden="true" />
            </Dropdown>
            <Dropdown
              ariaLabel={t`Pass on`}
              buttonClassName={quietButtonClass}
              items={
                others.length
                  ? others.map((member) => ({
                      label: member.user?.name ?? member.email ?? t`Someone`,
                      action: () =>
                        send({
                          type: "pass_on",
                          people: [member.publicId],
                          text: note,
                        }),
                    }))
                  : [{ label: t`Nobody else can open this board` }]
              }
            >
              {t`Pass on`}
              <HiChevronDown className="h-3 w-3" aria-hidden="true" />
            </Dropdown>
            <Dropdown
              ariaLabel={t`Later`}
              buttonClassName={quietButtonClass}
              items={[
                {
                  label: t`Tomorrow`,
                  action: () => until(addDays(new Date(), 1)),
                },
                {
                  label: t`Next Monday`,
                  action: () => until(nextMonday(new Date())),
                },
                {
                  label: t`In two weeks`,
                  action: () => until(addDays(new Date(), 14)),
                },
              ]}
            >
              {t`Later`}
              <HiChevronDown className="h-3 w-3" aria-hidden="true" />
            </Dropdown>
          </span>
        )}
        {!isOpen && (
          <Button size="sm" type="button" variant="ghost" onClick={onDone}>
            {t`Cancel`}
          </Button>
        )}
      </div>
    </fieldset>
  );
}

const eventText = (event: QuestionEvent, asker: string) => {
  const who = nameOf(event.by);
  switch (event.type) {
    case "asked":
      return t`${who} asked this`;
    case "revised":
      return t`${who} changed the question`;
    case "answered":
      return t`${who} answered`;
    case "sent_back":
      return t`${who} sent it back to ${asker}`;
    case "passed_on": {
      const people = event.passedTo.join(", ");
      return t`${who} passed it on to ${people}`;
    }
    case "comment":
      return t`${who} commented`;
    case "understood":
      return t`${who} understood`;
    case "decided":
      return t`${who} decided`;
    case "withdrawn":
      return t`${who} withdrew the question`;
  }
};

function EventLine({
  event,
  asker,
  pagePublicId,
}: {
  event: QuestionEvent;
  asker: string;
  pagePublicId: string;
}) {
  const { dateLocale } = useLocalisation();
  const said = [
    event.reason && reasonText(event.reason),
    verdict(event, dateLocale),
    event.text,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="text-[13px]">
      <span className={mutedClass}>
        {eventText(event, asker)}
        {", "}
        {formatDistanceToNow(new Date(event.at), {
          addSuffix: true,
          locale: dateLocale,
        })}
      </span>
      {said && (
        <span className="block break-words whitespace-pre-wrap">{said}</span>
      )}
      <AnswerFiles files={event.attachments} pagePublicId={pagePublicId} />
    </li>
  );
}

function CommentForm({
  question,
  pagePublicId,
  onDone,
}: {
  question: Question;
  pagePublicId: string;
  onDone: () => void;
}) {
  const say = useSay();
  const [text, setText] = useState("");
  const { addNote } = useQuestionActions(pagePublicId);
  return (
    <form
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        addNote.mutate(
          {
            questionPublicId: question.publicId,
            data: { type: "comment", text: text.trim() },
          },
          { onSuccess: onDone, onError: say },
        );
      }}
    >
      <textarea
        autoFocus
        rows={2}
        aria-label={t`Comment`}
        placeholder={t`Write a comment`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className={twMerge(fieldClass, "field-sizing-content resize-y")}
      />
      <div className="mt-2 flex gap-1.5">
        <Button
          size="sm"
          type="submit"
          disabled={!text.trim()}
          isLoading={addNote.isPending}
        >
          {t`Comment`}
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>
          {t`Cancel`}
        </Button>
      </div>
    </form>
  );
}

function Changed({ question }: { question: Question }) {
  const before = whatChanged(question);
  if (!before) return null;
  return (
    <details className="mt-2 text-[13px]">
      <summary className="w-fit cursor-pointer font-medium">
        {t`This question changed. See what it was`}
      </summary>
      <div className="mt-1 space-y-1 border-l-2 border-light-500 pl-3 text-light-900 dark:border-dark-500 dark:text-dark-900">
        {before.title && <p>{before.title}</p>}
        {before.content && (
          <p className="whitespace-pre-wrap">{before.content}</p>
        )}
        {before.options && <p>{before.options.join(", ")}</p>}
      </div>
    </details>
  );
}

/** One question where it stands in the text, from asking to answered. */
function LoadedQuestion({
  question,
  pagePublicId,
  onRemove,
}: {
  question: Question;
  pagePublicId: string;
  onRemove?: () => void;
}) {
  const { dateLocale } = useLocalisation();
  const page = useQuestionsOnPage();
  const { canCreateComment } = usePermissions();
  const say = useSay();
  const { respond, addNote } = useQuestionActions(pagePublicId);
  const [mode, setMode] = useState<"answer" | "comment" | null>(null);
  const [hasDetails, setHasDetails] = useState(false);
  const { status, answer, sentBack } = question;
  const asker = askerOf(question);
  const isYours = isForYou(question);
  const isAway = !!question.laterUntil && question.laterUntil > today();
  const isOpen = status === "open";
  const isDecidedByAgent = !!answer?.by?.agent;
  const lastAnswer = question.events
    .filter(({ type }) => type === "answered" || type === "decided")
    .at(-1);
  const understood =
    answer &&
    question.events
      .slice(lastAnswer ? question.events.indexOf(lastAnswer) : 0)
      .filter(({ type }) => type === "understood")
      .at(-1);
  const comments = question.events.filter(
    ({ type, text }) => type === "comment" || (type === "passed_on" && !!text),
  );
  const people = peopleText(question);
  const peopleNames = new Intl.ListFormat(undefined, {
    type: "disjunction",
  }).format(people);
  // The server has the last word on whether an answer may be changed.
  const mayChange =
    status === "answered" && isYours && (isDecidedByAgent || !!answer);

  const menu: MenuEntry[][] = [
    [
      ...(canCreateComment && status !== "withdrawn"
        ? [
            {
              label: t`Comment`,
              icon: <HiOutlineChatBubbleLeft />,
              action: () => setMode("comment"),
            },
          ]
        : []),
      {
        label: hasDetails ? t`Hide history` : t`Show history`,
        icon: <HiOutlineClock />,
        action: () => setHasDetails(!hasDetails),
      },
      ...(mayChange
        ? [
            {
              label: t`Change the answer`,
              icon: <HiOutlinePencil />,
              action: () => setMode("answer"),
            },
          ]
        : []),
    ],
    [
      ...(question.isMine && page?.onEdit && status !== "withdrawn"
        ? [
            {
              label: t`Edit question`,
              icon: <HiOutlinePencil />,
              action: () => page.onEdit?.(question.publicId),
            },
          ]
        : []),
      ...(onRemove
        ? [
            {
              label: t`Remove question`,
              icon: <HiOutlineTrash />,
              isDanger: true,
              action: () => {
                if (!isOpen && status !== "back") return onRemove();
                addNote.mutate(
                  {
                    questionPublicId: question.publicId,
                    data: { type: "withdrawn" },
                  },
                  { onSuccess: onRemove, onError: say },
                );
              },
            },
          ]
        : []),
    ],
  ];
  const menuButton = (
    <Dropdown
      items={menu}
      ariaLabel={t`Question options`}
      buttonClassName="-mt-0.5 -mr-1 h-7 w-7 hover:bg-light-300 dark:hover:bg-dark-300"
    >
      <HiEllipsisHorizontal className="h-5 w-5 text-light-950 dark:text-dark-950" />
    </Dropdown>
  );

  const extras = (
    <>
      {mode === "comment" && (
        <CommentForm
          question={question}
          pagePublicId={pagePublicId}
          onDone={() => setMode(null)}
        />
      )}
      {hasDetails && (
        <ol
          aria-label={t`History`}
          className="mt-3 space-y-2 border-t border-light-400 pt-3 dark:border-dark-400"
        >
          {question.events.map((event) => (
            <EventLine
              key={event.publicId}
              event={event}
              asker={asker}
              pagePublicId={pagePublicId}
            />
          ))}
        </ol>
      )}
    </>
  );

  if (status === "withdrawn")
    return (
      <div className={twMerge(boxClass, "flex gap-2 px-4 py-3")}>
        <div className={twMerge(mutedClass, "min-w-0 flex-1 text-[13px]")}>
          <p className="break-words">
            {t`No longer asked`}: {question.title}
          </p>
          {extras}
        </div>
        {menuButton}
      </div>
    );

  if (status === "answered" && answer && mode !== "answer") {
    const who = nameOf(answer.by);
    const when = showDay(answer.at, dateLocale);
    const given = verdict(answer, dateLocale);
    const Icon =
      answer.outcome === "changes"
        ? HiArrowUturnLeft
        : answer.outcome === "declined"
          ? HiXMark
          : HiCheck;
    return (
      <div className={twMerge(boxClass, "flex gap-2.5 px-4 py-3")}>
        <Icon
          className={twMerge(
            "mt-0.5 h-4 w-4 shrink-0 text-light-900 dark:text-dark-900",
            Icon === HiCheck && "text-emerald-600 dark:text-emerald-400",
          )}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className={twMerge(mutedClass, "text-[13px] break-words")}>
            {question.title}
          </p>
          <p className="font-medium break-words whitespace-pre-wrap">
            {given || answer.text}
          </p>
          {given && answer.text && (
            <p className="break-words whitespace-pre-wrap">{answer.text}</p>
          )}
          <AnswerFiles files={answer.attachments} pagePublicId={pagePublicId} />
          <p className={mutedClass}>{`${who}, ${when}`}</p>
          {understood && (
            <p className="mt-1 text-[13px] break-words">
              <span className="font-medium">{t`Understood`}: </span>
              {understood.text}
            </p>
          )}
          {extras}
        </div>
        {menuButton}
      </div>
    );
  }

  if (isOpen && isYours && isAway && mode !== "answer") {
    const until = showDay(question.laterUntil ?? "", dateLocale);
    return (
      <div className={twMerge(boxClass, "flex items-start gap-2 px-4 py-3")}>
        <div className="min-w-0 flex-1">
          <p className="break-words">{question.title}</p>
          <p className={mutedClass}>{t`Put away until ${until}`}</p>
          {extras}
        </div>
        <Button
          size="sm"
          variant="secondary"
          type="button"
          isLoading={respond.isPending}
          onClick={() =>
            respond.mutate(
              {
                questionPublicId: question.publicId,
                data: {
                  revision: question.revision,
                  response: { type: "later", until: null },
                },
              },
              { onError: say },
            )
          }
        >
          {t`Answer now`}
        </Button>
        {menuButton}
      </div>
    );
  }

  const due = question.dueDate && showDay(question.dueDate, dateLocale);
  const isLate = !!question.dueDate && question.dueDate < today();
  const canAnswer = isYours && (isOpen || mode === "answer");

  return (
    <div
      className={twMerge(
        boxClass,
        "px-4 pt-3.5 pb-4",
        isOpen && isYours && "border-indigo-400 dark:border-indigo-500",
      )}
    >
      <div className="flex gap-2.5">
        {status === "back" ? (
          <HiArrowUturnLeft
            className="mt-1 h-4 w-5 shrink-0 text-light-900 dark:text-dark-900"
            aria-hidden="true"
          />
        ) : (
          <HiQuestionMarkCircle
            className={twMerge(
              "mt-0.5 h-5 w-5 shrink-0",
              isYours
                ? "text-indigo-600 dark:text-indigo-400"
                : "text-light-800 dark:text-dark-800",
            )}
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-6 font-semibold break-words">
            {question.title}
          </p>
          <p className={mutedClass}>
            {t`${asker} asks ${peopleNames}`}
            {due && (
              <span className={isLate ? "text-red-600 dark:text-red-400" : ""}>
                {" · "}
                {t`by ${due}`}
              </span>
            )}
          </p>
        </div>
        {menuButton}
      </div>
      <div className="pl-[30px]">
        <Changed question={question} />
        {question.reason && (
          <p className="mt-2 break-words whitespace-pre-wrap">
            {question.reason}
          </p>
        )}
        {question.content && (
          <blockquote className="mt-3 max-h-96 overflow-y-auto rounded-md border border-light-400 bg-light-50 px-3 py-2.5 break-words whitespace-pre-wrap dark:border-dark-400 dark:bg-dark-100">
            {question.content}
          </blockquote>
        )}
        {question.waiting && (
          <p className={twMerge(mutedClass, "mt-2")}>
            {t`Waiting for this`}: {question.waiting}
          </p>
        )}
        {question.next && (
          <p className={twMerge(mutedClass, "mt-1")}>
            {t`After you answer`}: {question.next}
          </p>
        )}
        {comments.length > 0 && !hasDetails && (
          <ul aria-label={t`Comments`} className="mt-3 space-y-2">
            {comments.map((event) => (
              <EventLine
                key={event.publicId}
                event={event}
                asker={asker}
                pagePublicId={pagePublicId}
              />
            ))}
          </ul>
        )}
        {sentBack && (
          <div className="mt-3">
            <p className="font-medium">{t`Back with ${asker}`}</p>
            <p className="break-words whitespace-pre-wrap">
              {[reasonText(sentBack.reason), sentBack.text]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {isYours && mode !== "answer" && (
              <div className="mt-2">
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() => setMode("answer")}
                >
                  {t`Answer it after all`}
                </Button>
              </div>
            )}
          </div>
        )}
        {canAnswer
          ? page && (
              <AnswerForm
                // Starts over when it is another question than it was.
                key={`${question.revision}-${status}`}
                question={question}
                pagePublicId={pagePublicId}
                board={page.board}
                onDone={() => setMode(null)}
              />
            )
          : question.options.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5">
                {question.options.map(({ label, note }) => (
                  <li key={label}>
                    {label}
                    {note && <span className={mutedClass}> {note}</span>}
                  </li>
                ))}
              </ul>
            )}
        {extras}
      </div>
    </div>
  );
}

/** Fork addition. What a question's block in a page's text shows. */
export default function QuestionBlock({
  publicId,
  onRemove,
}: {
  publicId: string;
  /** Takes the block off the page. Not there without the right to. */
  onRemove?: () => void;
}) {
  const page = useQuestionsOnPage();
  const question = page?.questions?.find((q) => q.publicId === publicId);
  const box = useRef<HTMLDivElement>(null);
  const isFound = !!question;

  useEffect(() => {
    if (isFound && window.location.hash === `#question-${publicId}`)
      box.current?.scrollIntoView({ block: "center" });
  }, [isFound, publicId]);

  return (
    <div ref={box} data-question={publicId} className="scroll-my-8">
      {question && page ? (
        <LoadedQuestion
          question={question}
          pagePublicId={page.pagePublicId}
          onRemove={onRemove}
        />
      ) : page && !page.questions && !page.isError ? (
        <div
          className={twMerge(boxClass, "h-16 animate-pulse")}
          aria-hidden="true"
        />
      ) : (
        <div className={twMerge(boxClass, "flex items-center gap-3 px-4 py-3")}>
          <p className={twMerge(mutedClass, "flex-1 text-[13px]")}>
            {page?.isError
              ? t`Unable to load this question. Please try again.`
              : t`This question isn't on this page.`}
          </p>
          {onRemove && !page?.isError && (
            <Button
              size="sm"
              variant="secondary"
              type="button"
              onClick={onRemove}
            >
              {t`Remove`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
