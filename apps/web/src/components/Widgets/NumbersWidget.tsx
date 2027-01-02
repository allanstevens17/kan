import { t } from "@lingui/core/macro";
import { HiArrowDown, HiArrowUp, HiMinus } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";

import { useLocalisation } from "~/hooks/useLocalisation";
import { mutedClass, toneTextClass } from "./styles";
import { showNumber, withUnit } from "./widgetText";

type Item = WidgetOf<"numbers">["items"][number];

const WIDTH = 120;
const HEIGHT = 28;

function Trend({ values }: { values: number[] }) {
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const points = values.map((value, index): [number, number] => [
    3 + (index / (values.length - 1)) * (WIDTH - 6),
    HEIGHT - 4 - ((value - low) / range) * (HEIGHT - 8),
  ]);
  const last = points.at(-1);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      aria-hidden="true"
      className="mt-2 max-w-full"
    >
      <polyline
        points={points.map((point) => point.join()).join(" ")}
        fill="none"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        className="stroke-light-800 dark:stroke-dark-800"
      />
      {last && (
        <circle
          cx={last[0]}
          cy={last[1]}
          r={3}
          style={{ fill: "var(--series-1)" }}
        />
      )}
    </svg>
  );
}

const changeTone = (change: number, better: Item["better"] = "up") => {
  if (!change || better === "neither") return "neutral";
  return change > 0 === (better === "up") ? "good" : "bad";
};

function Figure({ item }: { item: Item }) {
  const local = useLocalisation();
  const { label, value, unit, change, changeUnit, versus, goal, trend, note } =
    item;
  const isNumber = typeof value === "number";
  const text = isNumber
    ? showNumber(value, local, { unit, isShort: Math.abs(value) >= 1_000_000 })
    : withUnit(value, unit);
  const Arrow = !change ? HiMinus : change > 0 ? HiArrowUp : HiArrowDown;
  const reached =
    isNumber && goal ? Math.min(Math.max(value / goal, 0), 1) : null;

  return (
    <li className="min-w-0 border-light-400 py-3.5 pr-4 pl-4 dark:border-dark-400">
      <p className={twMerge(mutedClass, "truncate")} title={label}>
        {label}
      </p>
      <p
        className="mt-0.5 text-[1.625rem] leading-8 font-semibold tracking-tight break-words"
        title={isNumber ? showNumber(value, local, { unit }) : undefined}
      >
        {text}
      </p>
      {(change !== undefined || versus) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs leading-5">
          {change !== undefined && (
            <span
              className={twMerge(
                "inline-flex items-center gap-0.5 font-medium whitespace-nowrap",
                toneTextClass[changeTone(change, item.better)],
              )}
            >
              <Arrow
                className="h-3 w-3"
                aria-label={change ? (change > 0 ? t`Up` : t`Down`) : undefined}
              />
              {change
                ? showNumber(Math.abs(change), local, {
                    unit: changeUnit ?? "%",
                  })
                : t`No change`}
            </span>
          )}
          {versus && (
            <span className="text-light-900 dark:text-dark-900">
              {t`vs ${versus}`}
            </span>
          )}
        </p>
      )}
      {trend && <Trend values={trend} />}
      {goal !== undefined && (
        <div className="mt-2.5">
          {reached !== null && (
            <div className="h-1 overflow-hidden rounded-full bg-light-400 dark:bg-dark-400">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${reached * 100}%`,
                  background: "var(--series-1)",
                }}
              />
            </div>
          )}
          <p className={twMerge(mutedClass, "mt-1")}>
            {t`Goal`} {showNumber(goal, local, { unit })}
          </p>
        </div>
      )}
      {note && <p className={twMerge(mutedClass, "mt-1")}>{note}</p>}
    </li>
  );
}

/** Fork addition. Figures in one box, next to each other where they fit. */
export default function NumbersWidget({
  widget,
}: {
  widget: WidgetOf<"numbers">;
}) {
  return (
    // The lines are drawn between them only: the outer ones fall outside.
    <div className="overflow-hidden">
      <ul
        className={twMerge(
          "-mt-px -ml-px grid [&>li]:border-t [&>li]:border-l",
          // Never three with one left over under them.
          widget.items.length % 4 === 0
            ? "grid-cols-2 @[38rem]/widget:grid-cols-4"
            : "grid-cols-[repeat(auto-fit,minmax(min(9.5rem,100%),1fr))]",
        )}
      >
        {widget.items.map((item, index) => (
          <Figure key={index} item={item} />
        ))}
      </ul>
    </div>
  );
}
