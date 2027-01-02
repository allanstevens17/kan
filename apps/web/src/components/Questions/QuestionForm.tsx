import { t } from "@lingui/core/macro";
import { useId, useState } from "react";
import { HiMiniPlus, HiXMark } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useAskQuestion, useReviseQuestion } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import type { QuestionsBoard } from "./QuestionsContext";
import type { Question } from "./questionText";
import Button from "~/components/Button";
import Checkbox from "~/components/Checkbox";
import { useModal } from "~/providers/modal";
import { useBoardAssignableMembers } from "~/views/card/components/memberOptions";
import { useKeepQuestion } from "./QuestionsContext";

const fieldClass =
  "block w-full rounded-md border-0 bg-transparent px-3 py-1.5 text-sm text-neutral-900 ring-1 ring-light-600 ring-inset placeholder:text-light-800 focus:ring-2 focus:ring-light-700 focus:outline-hidden dark:text-dark-1000 dark:ring-dark-600 dark:placeholder:text-dark-800 dark:focus:ring-dark-700";
const labelClass =
  "block pb-1.5 text-sm font-medium text-neutral-900 dark:text-dark-1000";

type Option = Question["options"][number];

/** Fork addition. Asks a question on a page, or changes one. */
export default function QuestionForm({
  pagePublicId,
  board,
  question,
  onAsked,
}: {
  pagePublicId: string;
  board: QuestionsBoard;
  /** The one to change. */
  question?: Question;
  /** With a new one's ID, to put it in the text. */
  onAsked: (publicId: string) => void;
}) {
  const id = useId();
  const { closeModal } = useModal();
  const { data: session } = authClient.useSession();
  const { keep } = useKeepQuestion(pagePublicId);
  const members = (useBoardAssignableMembers(board) ?? []).filter(
    ({ status, user }) => status === "active" && user?.id,
  );
  const ask = useAskQuestion();
  const revise = useReviseQuestion();
  const isSaving = ask.isPending || revise.isPending;

  const [kind, setKind] = useState(question?.kind ?? "choose");
  const [title, setTitle] = useState(question?.title ?? "");
  const [options, setOptions] = useState<Option[]>(
    question?.options.length
      ? question.options
      : [{ label: "" }, { label: "" }],
  );
  const [isMultiple, setIsMultiple] = useState(question?.isMultiple ?? false);
  const [content, setContent] = useState(question?.content ?? "");
  const [input, setInput] = useState(question?.input ?? "text");
  const [people, setPeople] = useState<string[]>([]);
  const [reason, setReason] = useState(question?.reason ?? "");
  const [next, setNext] = useState(question?.next ?? "");
  const [dueDate, setDueDate] = useState(question?.dueDate ?? "");
  const [problem, setProblem] = useState<string | null>(null);

  const kinds = [
    { value: "choose", label: t`Choose` },
    { value: "approve", label: t`Approve` },
    { value: "write", label: t`Write` },
    { value: "do", label: t`Do` },
  ] as const;

  const save = () => {
    const filled = options.filter(({ label }) => label.trim());
    if (!title.trim()) return setProblem(t`Write the question first.`);
    if (kind === "choose" && filled.length < 2)
      return setProblem(t`Give at least two options to choose from.`);
    if (kind === "approve" && !content.trim())
      return setProblem(t`Write exactly what is to be approved.`);
    if (!question && !people.length)
      return setProblem(t`Choose who the question is for.`);
    const data = {
      kind,
      title: title.trim(),
      reason,
      next,
      content: kind === "approve" ? content : undefined,
      options: kind === "choose" ? filled : undefined,
      isMultiple: kind === "choose" ? isMultiple : undefined,
      input: kind === "write" ? input : undefined,
      dueDate: dueDate || null,
    };
    const onError = (error: unknown) =>
      setProblem(
        error instanceof Error && error.message
          ? error.message
          : t`Please try again.`,
      );
    setProblem(null);
    if (question)
      revise.mutate(
        { questionPublicId: question.publicId, data },
        {
          onSuccess: (res) => {
            keep(res);
            closeModal();
          },
          onError,
        },
      );
    else
      ask.mutate(
        { pagePublicId, data: { ...data, people, isPlaced: true } },
        {
          onSuccess: (res) => {
            keep(res);
            closeModal();
            onAsked(res.data.publicId);
          },
          onError,
        },
      );
  };

  const setOption = (place: number, label: string) =>
    setOptions((now) =>
      now.map((option, index) =>
        index === place ? { ...option, label } : option,
      ),
    );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="space-y-4 px-5 pt-5 pb-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-neutral-900 dark:text-dark-1000">
            {question ? t`Edit question` : t`Ask a question`}
          </h2>
          <button
            type="button"
            aria-label={t`Close`}
            onClick={closeModal}
            className="rounded p-1 text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-300"
          >
            <HiXMark className="h-5 w-5" />
          </button>
        </div>
        {question?.status === "answered" && (
          <p className="text-sm text-light-950 dark:text-dark-950">
            {t`This was answered already. If you change it, that answer no longer counts and it is asked again.`}
          </p>
        )}
        <div
          role="radiogroup"
          aria-label={t`Kind of question`}
          className="grid grid-cols-4 gap-1 rounded-md bg-light-200 p-1 dark:bg-dark-200"
        >
          {kinds.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={twMerge(
                "rounded-[5px] px-2 py-1.5 text-xs font-medium text-light-950 dark:text-dark-950",
                kind === value &&
                  "bg-white text-neutral-900 shadow-xs dark:bg-dark-400 dark:text-dark-1000",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div>
          <label htmlFor={`${id}-title`} className={labelClass}>
            {kind === "do" ? t`What needs doing?` : t`Question`}
          </label>
          <input
            id={`${id}-title`}
            autoFocus
            maxLength={300}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={fieldClass}
          />
        </div>
        {kind === "choose" && (
          <fieldset>
            <legend className={labelClass}>{t`Options`}</legend>
            <div className="space-y-1.5">
              {options.map(({ label }, place) => {
                const number = place + 1;
                return (
                  <div key={place} className="flex items-center gap-1">
                    <input
                      aria-label={t`Option ${number}`}
                      maxLength={200}
                      value={label}
                      onChange={(event) => setOption(place, event.target.value)}
                      className={fieldClass}
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        aria-label={t`Remove option ${number}`}
                        onClick={() =>
                          setOptions((now) =>
                            now.filter((_, index) => index !== place),
                          )
                        }
                        className="rounded p-1.5 text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-300"
                      >
                        <HiXMark className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                iconLeft={<HiMiniPlus className="h-4 w-4" />}
                disabled={options.length >= 10}
                onClick={() => setOptions((now) => [...now, { label: "" }])}
              >
                {t`Add option`}
              </Button>
              <label className="flex items-center gap-2 text-xs text-neutral-900 dark:text-dark-1000">
                <Checkbox
                  checked={isMultiple}
                  onChange={(event) => setIsMultiple(event.target.checked)}
                />
                {t`More than one can be chosen`}
              </label>
            </div>
          </fieldset>
        )}
        {kind === "approve" && (
          <div>
            <label htmlFor={`${id}-content`} className={labelClass}>
              {t`What is to be approved, word for word`}
            </label>
            <textarea
              id={`${id}-content`}
              rows={4}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              className={fieldClass}
            />
          </div>
        )}
        {kind === "write" && (
          <div>
            <label htmlFor={`${id}-input`} className={labelClass}>
              {t`The answer is`}
            </label>
            <select
              id={`${id}-input`}
              value={input}
              onChange={(event) => setInput(event.target.value as typeof input)}
              className={fieldClass}
            >
              <option value="text">{t`Text`}</option>
              <option value="number">{t`A number`}</option>
              <option value="date">{t`A date`}</option>
            </select>
          </div>
        )}
        {!question && (
          <fieldset>
            <legend className={labelClass}>{t`Who is it for?`}</legend>
            <div className="flex max-h-36 flex-wrap gap-x-5 gap-y-2 overflow-y-auto">
              {members.map(({ publicId, user, email }) => (
                <label
                  key={publicId}
                  className="flex items-center gap-2 text-sm text-neutral-900 dark:text-dark-1000"
                >
                  <Checkbox
                    checked={people.includes(publicId)}
                    onChange={(event) =>
                      setPeople((now) =>
                        event.target.checked
                          ? [...now, publicId]
                          : now.filter((other) => other !== publicId),
                      )
                    }
                  />
                  {user?.id === session?.user.id
                    ? t`Me`
                    : (user?.name ?? email)}
                </label>
              ))}
            </div>
            {people.length > 1 && (
              <p className="pt-1.5 text-xs text-light-900 dark:text-dark-900">
                {t`The first answer settles it.`}
              </p>
            )}
          </fieldset>
        )}
        <div>
          <label htmlFor={`${id}-reason`} className={labelClass}>
            {t`Why you ask (optional)`}
          </label>
          <textarea
            id={`${id}-reason`}
            rows={2}
            maxLength={2000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={fieldClass}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <div>
            <label htmlFor={`${id}-next`} className={labelClass}>
              {t`What happens next (optional)`}
            </label>
            <input
              id={`${id}-next`}
              maxLength={2000}
              value={next}
              onChange={(event) => setNext(event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor={`${id}-due`} className={labelClass}>
              {t`By when (optional)`}
            </label>
            <input
              id={`${id}-due`}
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className={fieldClass}
            />
          </div>
        </div>
        {problem && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {problem}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-light-600 px-5 py-4 dark:border-dark-600">
        <Button type="button" variant="ghost" onClick={closeModal}>
          {t`Cancel`}
        </Button>
        <Button type="submit" isLoading={isSaving}>
          {question ? t`Ask again` : t`Ask`}
        </Button>
      </div>
    </form>
  );
}
