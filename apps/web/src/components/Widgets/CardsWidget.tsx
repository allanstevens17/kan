import Link from "next/link";
import { plural, t } from "@lingui/core/macro";
import { format, isPast } from "date-fns";
import { HiCheckCircle } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";
import { useGetBoard } from "@kan/api-client/hooks";

import { useLocalisation } from "~/hooks/useLocalisation";
import { getApiErrorStatus } from "~/utils/apiError";
import { HorizontalBars } from "./ChartWidget";
import { mutedClass, toneTextClass } from "./styles";
import { useWidgetsPage } from "./WidgetsContext";

const SHOWN = 10;
const REFRESH_MS = 60_000;

/**
 * Fork addition. Cards of a board as they are now. Kan reads them as whoever
 * looks at the page, so nobody sees a card here they couldn't open.
 */
export default function CardsWidget({ widget }: { widget: WidgetOf<"cards"> }) {
  const { dateLocale, formatNumber } = useLocalisation();
  const {
    board: boardPublicId,
    show = "list",
    by = "list",
    lists,
    labels,
    which = "open",
    limit = SHOWN,
  } = widget;
  // Visitors have no account to read it with, and would be asked to sign in.
  const canAsk = !!useWidgetsPage();
  const { data: board, error } = useGetBoard(boardPublicId, undefined, {
    query: {
      enabled: canAsk,
      select: (res) => res.data,
      retry: false,
      refetchInterval: REFRESH_MS,
    },
  });

  if (error || !canAsk)
    return (
      <p className={mutedClass}>
        {!canAsk || [403, 404].includes(getApiErrorStatus(error) ?? 0)
          ? t`These cards are on a board you can't open.`
          : t`Unable to load these cards.`}
      </p>
    );
  if (!board)
    return (
      <div className="h-16 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
    );

  const isSame = (one: string) => (other: string) =>
    one.trim().toLowerCase() === other.trim().toLowerCase();
  const wantedLabels = labels
    ? board.labels.filter(({ name }) => labels.some(isSame(name)))
    : undefined;
  const isLate = (card: {
    completedAt: string | null;
    dueDate: string | null;
  }) => !card.completedAt && !!card.dueDate && isPast(new Date(card.dueDate));
  const shownLists = board.lists.filter(
    ({ name }) => !lists || lists.some(isSame(name)),
  );
  const cards = shownLists.flatMap((list) =>
    list.cards
      .filter(
        (card) =>
          (which === "all" ||
            (which === "late"
              ? isLate(card)
              : !!card.completedAt === (which === "done"))) &&
          (!wantedLabels ||
            wantedLabels.some(({ publicId }) =>
              card.labelPublicIds.includes(publicId),
            )),
      )
      .map((card) => ({ ...card, list })),
  );
  const boardLink = (
    <>
      {t`Board`}:{" "}
      <Link
        href={`/boards/${boardPublicId}`}
        className="font-normal! text-inherit! underline-offset-2 hover:underline"
      >
        {board.name}
      </Link>
    </>
  );

  if (show === "count")
    return (
      <div>
        <p className="text-[1.625rem] leading-8 font-semibold tracking-tight">
          {formatNumber(cards.length)}
        </p>
        <p className={mutedClass}>{boardLink}</p>
      </div>
    );

  if (show === "bars") {
    const groups =
      by === "label"
        ? (wantedLabels ?? board.labels)
            .map(({ name, publicId }) => ({
              name,
              count: cards.filter((card) =>
                card.labelPublicIds.includes(publicId),
              ).length,
            }))
            .filter(({ count }) => count)
        : shownLists.map(({ name, publicId }) => ({
            name,
            count: cards.filter(({ list }) => list.publicId === publicId)
              .length,
          }));
    return groups.length ? (
      <HorizontalBars
        chart={{
          type: "chart",
          kind: "bar",
          labels: groups.map(({ name }) => name),
          series: [{ label: "", values: groups.map(({ count }) => count) }],
        }}
      />
    ) : (
      <p className={mutedClass}>{t`No cards`}</p>
    );
  }

  const byDate = [...cards].sort((a, b) =>
    (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"),
  );
  const shown = (which === "late" ? byDate : cards).slice(0, limit);
  const more = cards.length - shown.length;
  return (
    <>
      {shown.length > 0 && (
        <ul className="-mt-2 divide-y divide-light-400 dark:divide-dark-400">
          {shown.map((card) => (
            <li key={card.publicId}>
              <Link
                href={`/cards/${card.publicId}`}
                className="group/card flex items-baseline gap-3 py-2 font-normal! text-inherit!"
              >
                <span className="min-w-0 flex-1 leading-6 break-words underline-offset-2 group-hover/card:underline">
                  {card.completedAt && (
                    <HiCheckCircle
                      aria-label={t`Done`}
                      className="mr-1 inline h-4 w-4 align-[-3px] text-green-600 dark:text-green-500"
                    />
                  )}
                  {card.title}
                </span>
                <span
                  className={twMerge(mutedClass, "max-w-32 shrink-0 truncate")}
                >
                  {card.list.name}
                </span>
                {card.dueDate && (
                  <span
                    className={twMerge(
                      mutedClass,
                      "shrink-0 tabular-nums",
                      isLate(card) && toneTextClass.bad,
                    )}
                  >
                    {format(new Date(card.dueDate), "d MMM", {
                      locale: dateLocale,
                    })}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className={twMerge(mutedClass, shown.length > 0 && "mt-1")}>
        {!shown.length
          ? t`No cards`
          : more > 0
            ? plural(more, { one: "And # more", other: "And # more" })
            : null}{" "}
        {boardLink}
      </p>
    </>
  );
}
