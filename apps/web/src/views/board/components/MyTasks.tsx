import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { plural, t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { parseISO } from "date-fns";
import { useMemo, useState } from "react";
import {
  HiChevronDown,
  HiOutlineCheckCircle,
  HiOutlineQuestionMarkCircle,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { updateChecklistItem } from "@kan/api-client/hooks";

import type { Checked, Task, TaskGroup, WaitingPage } from "../myTasks";
import Button from "~/components/Button";
import DoneCheck from "~/components/DoneCheck";
import { refreshForYou, useMyTasks } from "~/hooks/useForYou";
import { useLocalisation } from "~/hooks/useLocalisation";
import { useStoredFlag } from "~/hooks/useStoredFlag";
import { usePopup } from "~/providers/popup";
import { actorName } from "~/utils/agents";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { updateCardFromInput } from "~/utils/cardMutations";
import { dueDateClass, formatDueDate } from "~/utils/dueDate";
import { isPlainClick } from "~/utils/isPlainClick";
import { pageUrl } from "~/utils/pageUrl";
import {
  filterTasks,
  groupOf,
  sortTasks,
  taskGroups,
  taskKey,
  withChecked,
} from "../myTasks";
import { clearTaskFilter, useTaskFilter } from "../useTaskFilter";
import { PageSheet, PageSkeleton } from "./PageView";

const mutedClass = "text-xs text-light-900 dark:text-dark-900";
const rowClass =
  "flex min-w-0 flex-1 items-start gap-3 rounded-md py-2 pr-3 outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700";

const groupName = (group: TaskGroup) =>
  ({
    late: t`Late`,
    today: t`Today`,
    week: t`This week`,
    later: t`Later`,
    none: t`No date`,
  })[group];

/** Folded away or not, which is kept for the next time. */
function Group({
  id,
  name,
  count,
  isUrgent,
  children,
}: {
  id: string;
  name: string;
  count: number;
  isUrgent?: boolean;
  children: ReactNode;
}) {
  const [isFolded, setIsFolded] = useStoredFlag(`kan_my-tasks-folded-${id}`);

  return (
    <section className="mb-5">
      <h2>
        <button
          type="button"
          aria-expanded={!isFolded}
          onClick={() => setIsFolded(!isFolded)}
          className={twMerge(
            "mb-1 flex w-full items-center gap-2 rounded-md px-3 py-1 text-left text-[13px] font-semibold text-neutral-900 outline-hidden hover:bg-light-200 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-1000 dark:hover:bg-dark-200 dark:focus-visible:ring-dark-700",
            isUrgent && "text-red-600 dark:text-red-400",
          )}
        >
          {name}
          <span className={twMerge(mutedClass, "font-medium tabular-nums")}>
            {count}
          </span>
          <HiChevronDown
            className={twMerge(
              "ml-auto h-3.5 w-3.5 text-light-900 transition-transform dark:text-dark-900",
              isFolded && "-rotate-90",
            )}
            aria-hidden="true"
          />
        </button>
      </h2>
      {!isFolded && <ul>{children}</ul>}
    </section>
  );
}

function TaskRow({
  task,
  cardPrefix,
  isDone,
  isOpen,
  href,
  onOpen,
  onToggle,
}: {
  task: Task;
  cardPrefix: string;
  isDone: boolean;
  /** Its card is in the panel. */
  isOpen: boolean;
  href: string;
  onOpen: () => void;
  /** Not there without the right to. */
  onToggle?: () => void;
}) {
  const { dateLocale } = useLocalisation();
  const { card, board } = task;
  const dueDate = task.dueDate ? new Date(task.dueDate) : null;
  const number =
    card.cardNumber === null ? undefined : `${cardPrefix}-${card.cardNumber}`;

  return (
    <li
      data-card-id={card.publicId}
      className={twMerge(
        "flex items-start gap-3 rounded-md pl-3 hover:bg-light-200 dark:hover:bg-dark-200",
        isOpen && "bg-light-200 dark:bg-dark-200",
      )}
    >
      {/* As tall as the first line, so the circle sits in its middle. */}
      <span className="flex h-9 w-[22px] shrink-0 items-center">
        <DoneCheck isDone={isDone} onToggle={onToggle} />
      </span>
      <Link
        href={href}
        aria-current={isOpen || undefined}
        onClick={(event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          onOpen();
        }}
        className={rowClass}
      >
        <span title={number} className="min-w-0 flex-1">
          <span
            className={twMerge(
              "line-clamp-2 text-sm break-words text-neutral-900 dark:text-dark-1000",
              isDone && "text-light-900 line-through dark:text-dark-900",
            )}
          >
            {task.title}
          </span>
          <span className={twMerge(mutedClass, "mt-0.5 block truncate")}>
            {board.name} · {task.type === "step" ? card.title : card.listName}
          </span>
        </span>
        {dueDate && (
          <time
            dateTime={dueDate.toISOString()}
            className={twMerge(
              mutedClass,
              "mt-0.5 shrink-0 tabular-nums",
              dueDateClass(dueDate, isDone),
            )}
          >
            {formatDueDate(dueDate, dateLocale)}
          </time>
        )}
      </Link>
    </li>
  );
}

function WaitingRow({
  page,
  person,
}: {
  page: WaitingPage;
  person: { name: string | null; isYou: boolean };
}) {
  const { i18n } = useLingui();
  const { dateLocale } = useLocalisation();
  const count = page.questionPublicIds.length;
  const names = (of: (asker: WaitingPage["askedBy"][number]) => string) =>
    new Intl.ListFormat(i18n.locale).format(page.askedBy.map(of));
  const from = names((asker) => asker.agent?.name ?? asker.name ?? t`Someone`);
  const who = person.name ?? t`Someone`;
  const questions = plural(count, { one: "# question", other: "# questions" });
  const [first] = page.questionPublicIds;

  return (
    <li className="flex rounded-md pl-3 hover:bg-light-200 dark:hover:bg-dark-200">
      <Link
        href={pageUrl(
          {
            publicId: page.publicId,
            boardPublicId: page.board.publicId,
            isInPages: page.board.isPagesArea,
          },
          first && `#question-${first}`,
        )}
        className={rowClass}
      >
        <HiOutlineQuestionMarkCircle
          className="mt-px h-[22px] w-[22px] shrink-0 text-blue-700 dark:text-blue-400"
          aria-hidden="true"
        />
        <span
          title={names((asker) =>
            actorName(asker.name ?? t`Someone`, asker.agent),
          )}
          className="min-w-0 flex-1"
        >
          <span className="line-clamp-2 text-sm font-medium break-words text-neutral-900 dark:text-dark-1000">
            {page.name}
          </span>
          <span className={twMerge(mutedClass, "mt-0.5 block truncate")}>
            {!from
              ? questions
              : person.isYou
                ? t`${questions} for you, from ${from}`
                : t`${questions} for ${who}, from ${from}`}
            {!page.board.isForYou &&
              ` · ${page.board.isPagesArea ? t`Pages` : page.board.name}`}
          </span>
        </span>
        {page.dueDate && (
          <time
            dateTime={page.dueDate}
            className={twMerge(
              mutedClass,
              "mt-0.5 shrink-0 tabular-nums",
              dueDateClass(parseISO(page.dueDate), false),
            )}
          >
            {formatDueDate(parseISO(page.dueDate), dateLocale)}
          </time>
        )}
      </Link>
    </li>
  );
}

function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-16 text-center">
      <HiOutlineCheckCircle
        className="h-10 w-10 text-light-800 dark:text-dark-800"
        aria-hidden="true"
      />
      <p className="mt-4 mb-1 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {title}
      </p>
      <p className="max-w-sm text-sm text-balance text-light-900 dark:text-dark-900">
        {children}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Checks things off on their own boards, and keeps them in sight here. */
function useCheckOff() {
  const queryClient = useQueryClient();
  const boardCache = useBoardCache();
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const [checked, setChecked] = useState<Checked>(new Map());

  const set = (task: Task, isDone: boolean | null) =>
    setChecked((before) => {
      const next = new Map(before);
      if (isDone === null) next.delete(taskKey(task));
      else next.set(taskKey(task), { task, isDone });
      return next;
    });

  const save = useMutation({
    mutationFn: async ({
      task,
      isDone,
    }: {
      task: Task;
      isDone: boolean;
    }): Promise<unknown> =>
      task.type === "card"
        ? updateCardFromInput({
            cardPublicId: task.publicId,
            completed: isDone,
          })
        : updateChecklistItem(task.publicId, { completed: isDone }),
    onSuccess: async (_data, { task, isDone }) => {
      void boardCache.invalidate(task.board.publicId);
      void cardCache.byId.invalidate({ cardPublicId: task.card.publicId });
      await refreshForYou(queryClient);
      // The list itself has it again.
      if (!isDone) set(task, null);
    },
    onError: (_error, { task, isDone }) => {
      set(task, isDone ? null : true);
      showPopup({
        header: t`Unable to check this off`,
        message: t`Please try again.`,
        icon: "error",
      });
    },
  });

  return {
    checked,
    toggle: (task: Task, isDone: boolean) => {
      set(task, isDone);
      save.mutate({ task, isDone });
    },
  };
}

/**
 * Fork addition. What waits for someone, which Kan finds on all the boards of
 * the workspace: the cards and steps with their name on them, and the pages
 * with questions for them.
 */
export default function MyTasks({
  boardPublicId,
  weekStartsOn,
  openCardId,
  getCardHref,
  onOpenCard,
}: {
  boardPublicId: string;
  weekStartsOn: 0 | 1 | 6;
  openCardId: string | null;
  getCardHref: (cardPublicId: string) => string;
  onOpenCard: (cardPublicId: string) => void;
}) {
  const router = useRouter();
  const { i18n } = useLingui();
  const { data, isError } = useMyTasks(boardPublicId);
  const { filter, sort, isFiltered } = useTaskFilter();
  const { checked, toggle } = useCheckOff();

  const groups = useMemo(() => {
    const now = new Date();
    const isDone = new Map(
      withChecked(data?.tasks ?? [], checked).map((row) => [
        row.task,
        row.isDone,
      ]),
    );
    const tasks = sortTasks(
      filterTasks([...isDone.keys()], filter),
      sort,
      i18n.locale,
    ).map((task) => ({
      task,
      isDone: !!isDone.get(task),
      group: groupOf(task, now, weekStartsOn),
    }));
    return taskGroups
      .map((id) => ({ id, rows: tasks.filter(({ group }) => group === id) }))
      .filter(({ rows }) => rows.length);
  }, [data, checked, filter, sort, i18n.locale, weekStartsOn]);

  if (!data)
    return (
      <PageSheet isBesideCard={!!openCardId}>
        {isError ? (
          <p className="p-8 text-sm text-light-950 dark:text-dark-950">
            {t`Unable to load these tasks. Please try again.`}
          </p>
        ) : (
          <PageSkeleton />
        )}
      </PageSheet>
    );

  const { person, pages } = data;
  const name = person.name ?? t`Someone`;
  // Pages are on boards too, but they aren't cards or steps.
  const waiting = filter.kinds.length
    ? []
    : pages.filter(
        ({ board }) =>
          !filter.boards.length || filter.boards.includes(board.publicId),
      );

  return (
    <PageSheet isBesideCard={!!openCardId}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-4 md:px-5">
        <div className="mx-auto max-w-[975px]">
          {waiting.length > 0 && (
            <Group
              id="pages"
              name={person.isYou ? t`Waiting for you` : t`Waiting for ${name}`}
              count={waiting.length}
            >
              {waiting.map((page) => (
                <WaitingRow key={page.publicId} page={page} person={person} />
              ))}
            </Group>
          )}
          {groups.map(({ id, rows }) => (
            <Group
              key={id}
              id={id}
              name={groupName(id)}
              count={rows.filter(({ isDone }) => !isDone).length}
              isUrgent={id === "late"}
            >
              {rows.map(({ task, isDone }) => (
                <TaskRow
                  key={taskKey(task)}
                  task={task}
                  cardPrefix={data.cardPrefix}
                  isDone={isDone}
                  isOpen={task.card.publicId === openCardId}
                  href={getCardHref(task.card.publicId)}
                  onOpen={() => onOpenCard(task.card.publicId)}
                  onToggle={
                    data.canCheckOff ? () => toggle(task, !isDone) : undefined
                  }
                />
              ))}
            </Group>
          ))}
          {!waiting.length &&
            !groups.length &&
            (isFiltered ? (
              <Empty
                title={t`Nothing matches the filter`}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void clearTaskFilter(router)}
                  >
                    {t`Clear filters`}
                  </Button>
                }
              />
            ) : (
              <Empty
                title={
                  person.isYou
                    ? t`Nothing is waiting for you`
                    : t`Nothing is waiting for ${name}`
                }
              >
                {person.isYou
                  ? t`Cards and checklist steps show up here by themselves once your name is on them, and so do pages with a question for you.`
                  : t`Cards and checklist steps show up here by themselves once their name is on them, and so do pages with a question for them.`}
              </Empty>
            ))}
        </div>
      </div>
    </PageSheet>
  );
}
