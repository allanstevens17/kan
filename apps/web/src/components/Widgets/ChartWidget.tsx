import type { KeyboardEvent, ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";

import { useLocalisation } from "~/hooks/useLocalisation";
import { mutedClass, seriesColor } from "./styles";
import { useSize } from "./useSize";
import { digitsFor, scaleFor, showLabel, showNumber } from "./widgetText";

type Chart = WidgetOf<"chart">;

const AXIS_HEIGHT = 24;
const TOP = 16;
const RIGHT = 16;
const LETTER = 6.3;
const MAX_BAR = 24;
const GAP = 2;

const Swatch = ({ place }: { place: number }) => (
  <span
    aria-hidden="true"
    className="h-2 w-2 shrink-0 rounded-[2px]"
    style={{ background: seriesColor(place) }}
  />
);

const Legend = ({ chart }: { chart: Chart }) =>
  chart.series.length > 1 && (
    <ul className={twMerge(mutedClass, "mb-2 flex flex-wrap gap-x-4 gap-y-1")}>
      {chart.series.map(({ label }, place) => (
        <li key={place} className="flex min-w-0 items-center gap-1.5">
          <Swatch place={place} />
          <span className="truncate">{label}</span>
        </li>
      ))}
    </ul>
  );

/** What is at one place in the chart, beside where the pointer is. */
function Tip({
  chart,
  index,
  x,
  y,
  width,
}: {
  chart: Chart;
  index: number;
  x: number;
  y?: number;
  width: number;
}) {
  const local = useLocalisation();
  const isLeft = x > width / 2;
  const values = chart.series.map(({ values }) => values[index] ?? null);
  return (
    <div
      className="pointer-events-none absolute z-10 max-w-60 rounded-md border border-light-400 bg-white px-2.5 py-2 text-xs leading-5 shadow-lg dark:border-dark-500 dark:bg-dark-300"
      style={{
        top: y ?? 0,
        ...(isLeft ? { right: width - x + 10 } : { left: x + 10 }),
      }}
    >
      <p className="font-medium">
        {showLabel(chart.labels[index] ?? "", local, true)}
      </p>
      {chart.series.map(({ label }, place) => {
        const value = values[place] ?? null;
        return (
          <p key={place} className="flex items-center gap-1.5">
            <Swatch place={place} />
            <span className="min-w-0 truncate text-light-950 dark:text-dark-950">
              {label}
            </span>
            <span className="ml-auto pl-3 font-medium tabular-nums">
              {value === null
                ? t`No data`
                : showNumber(value, local, { unit: chart.unit })}
            </span>
          </p>
        );
      })}
      {chart.stacked && chart.series.length > 1 && (
        <p className="flex border-t border-light-400 dark:border-dark-500">
          {t`Total`}
          <span className="ml-auto font-medium tabular-nums">
            {showNumber(
              values.reduce<number>((sum, value) => sum + (value ?? 0), 0),
              local,
              { unit: chart.unit },
            )}
          </span>
        </p>
      )}
    </div>
  );
}

/** A bar from the base line, round only where it ends. */
const barPath = (x: number, width: number, base: number, end: number) => {
  const height = Math.abs(end - base);
  const r = Math.min(4, width / 2, height);
  const turn = end < base ? r : -r;
  return `M${x},${base}V${end + turn}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + turn}V${base}Z`;
};

/** Pieces without a gap in them, as what a path goes through. */
const pieces = (points: ([number, number] | null)[]) =>
  points.reduce<[number, number][][]>(
    (all, point) => {
      if (point) all.at(-1)?.push(point);
      else if (all.at(-1)?.length) all.push([]);
      return all;
    },
    [[]],
  );

const through = (points: [number, number][]) =>
  points.map(([x, y], index) => `${index ? "L" : "M"}${x},${y}`).join("");

function Plot({ chart, label }: { chart: Chart; label: string }) {
  const local = useLocalisation();
  const { ref, box, width, height } = useSize();
  const [at, setAt] = useState<number | null>(null);
  const { kind, labels, series, stacked, unit, goal } = chart;
  const isBar = kind === "bar";

  // Where each value starts and ends, on top of the ones before it if stacked.
  const spans = series.map(({ values }, place) =>
    values.map((value, index): [number, number] | null => {
      if (value === null) return null;
      if (!stacked) return [0, value];
      const under = series
        .slice(0, place)
        .reduce((sum, { values }) => sum + (values[index] ?? 0), 0);
      return [under, under + value];
    }),
  );
  const ends = spans.flatMap((all) => all.flatMap((span) => span?.[1] ?? []));
  const ticks = scaleFor(
    [...(ends.length ? ends : [0]), ...(goal ? [goal.value] : [])],
    kind === "line",
  );
  const low = ticks[0] ?? 0;
  const high = ticks.at(-1) ?? 1;
  const how = { unit, isShort: true, digits: digitsFor(ticks) };
  const tickTexts = ticks.map((tick) => showNumber(tick, local, how));
  const left = Math.max(...tickTexts.map(({ length }) => length)) * LETTER + 10;
  const bottom = height - AXIS_HEIGHT;
  const inner = Math.max(width - left - RIGHT, 1);
  const band = inner / (isBar ? labels.length : Math.max(labels.length - 1, 1));
  const xOf = (index: number) =>
    left +
    (isBar
      ? band * (index + 0.5)
      : labels.length === 1
        ? inner / 2
        : band * index);
  const yOf = (value: number) =>
    bottom - ((value - low) / (high - low)) * (bottom - TOP);
  const base = yOf(Math.min(Math.max(0, low), high));

  const names = labels.map((one) => showLabel(one, local));
  const widest = Math.max(...names.map(({ length }) => length)) * LETTER + 14;
  const every = Math.max(Math.ceil(widest / band), 1);

  const columns = stacked ? 1 : series.length;
  // So many that there is no room between them, they stay within their own.
  const gap = band * 0.76 < columns * 2 * GAP ? 0 : GAP;
  const bar = Math.min(MAX_BAR, (band * 0.76 - gap * (columns - 1)) / columns);
  const isAlone = series.length === 1;
  const valueTexts = isAlone
    ? series[0]?.values.map((value) =>
        value === null ? "" : showNumber(value, local, how),
      )
    : undefined;
  const showsValues =
    isBar &&
    !!valueTexts &&
    Math.max(...valueTexts.map(({ length }) => length)) * LETTER + 4 < band;
  const lastPlace = Math.max(
    ...(series[0]?.values ?? []).map((value, index) =>
      value === null ? -1 : index,
    ),
  );

  // Where its name is furthest from what is drawn.
  const goalIsRight =
    !!goal &&
    !isBar &&
    [0, labels.length - 1]
      .map((index) =>
        Math.min(
          ...spans.map((all) => {
            const span = all[index];
            return span ? Math.abs(yOf(span[1]) - yOf(goal.value)) : Infinity;
          }),
        ),
      )
      .reduce((atStart, atEnd) => atEnd - atStart) > 0;

  const move = (clientX: number) => {
    if (!box) return;
    const x = clientX - box.getBoundingClientRect().left - left;
    setAt(
      Math.min(
        Math.max(isBar ? Math.floor(x / band) : Math.round(x / band), 0),
        labels.length - 1,
      ),
    );
  };
  const step = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    setAt((now) =>
      Math.min(
        Math.max((now ?? (by > 0 ? -1 : labels.length)) + by, 0),
        labels.length - 1,
      ),
    );
  };

  return (
    <div
      ref={ref}
      // So that arrow keys can go through it, as the pointer can.
      tabIndex={0}
      role="group"
      aria-label={label}
      onKeyDown={step}
      onBlur={() => setAt(null)}
      onPointerMove={({ clientX }) => move(clientX)}
      onPointerDown={({ clientX }) => move(clientX)}
      onPointerLeave={() => setAt(null)}
      className="relative flex-1 rounded-sm outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700"
      // As high as what is next to it.
      style={{ minHeight: chart.height ?? 220 }}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          className="absolute inset-0 overflow-visible text-[11px] tabular-nums"
        >
          {ticks.map((tick, place) => (
            <g key={tick}>
              <line
                x1={left}
                x2={width - RIGHT}
                y1={yOf(tick)}
                y2={yOf(tick)}
                className={
                  tick === 0 || (place === 0 && low > 0)
                    ? "stroke-light-600 dark:stroke-dark-600"
                    : "stroke-light-400 dark:stroke-dark-400"
                }
              />
              <text
                x={left - 8}
                y={yOf(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-light-900 dark:fill-dark-900"
              >
                {tickTexts[place]}
              </text>
            </g>
          ))}
          {at !== null &&
            (isBar ? (
              <rect
                x={xOf(at) - band / 2}
                y={TOP}
                width={band}
                height={bottom - TOP}
                className="fill-light-300 dark:fill-dark-300"
              />
            ) : (
              <line
                x1={xOf(at)}
                x2={xOf(at)}
                y1={TOP}
                y2={bottom}
                className="stroke-light-800 dark:stroke-dark-800"
              />
            ))}
          {names.map(
            (name, index) =>
              index % every === 0 && (
                <text
                  key={index}
                  x={xOf(index)}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-light-900 dark:fill-dark-900"
                >
                  {name}
                </text>
              ),
          )}
          {spans.map((all, place) => {
            const color = seriesColor(place);
            if (isBar)
              return (
                <g key={place} style={{ fill: color }}>
                  {all.map((span, index) => {
                    if (!span || span[0] === span[1]) return null;
                    const x =
                      xOf(index) -
                      (bar * columns + gap * (columns - 1)) / 2 +
                      (stacked ? 0 : place * (bar + gap));
                    if (!stacked)
                      return (
                        <path
                          key={index}
                          d={barPath(x, bar, base, yOf(span[1]))}
                        />
                      );
                    const isTop = series
                      .slice(place + 1)
                      .every(({ values }) => !values[index]);
                    const from = yOf(span[0]) - (span[0] ? GAP : 0);
                    const to = Math.min(yOf(span[1]), from - 0.5);
                    return isTop ? (
                      <path key={index} d={barPath(x, bar, from, to)} />
                    ) : (
                      <rect
                        key={index}
                        x={x}
                        y={to}
                        width={bar}
                        height={from - to}
                      />
                    );
                  })}
                </g>
              );
            const top = all.map((span, index): [number, number] | null =>
              span ? [xOf(index), yOf(span[1])] : null,
            );
            return (
              <g key={place}>
                {kind === "area" &&
                  (stacked ? (
                    <path
                      d={`${through(top.flatMap((point) => (point ? [point] : [])))}${through(
                        all
                          .flatMap((span, index): [number, number][] =>
                            span ? [[xOf(index), yOf(span[0])]] : [],
                          )
                          .reverse(),
                      ).replace("M", "L")}Z`}
                      style={{ fill: color, fillOpacity: 0.28 }}
                    />
                  ) : (
                    pieces(top).map(
                      (piece, index) =>
                        piece.length > 1 && (
                          <path
                            key={index}
                            d={`${through(piece)}V${base}H${piece[0]?.[0]}Z`}
                            style={{ fill: color, fillOpacity: 0.1 }}
                          />
                        ),
                    )
                  ))}
                {pieces(top).map((piece, index) =>
                  piece.length === 1 ? (
                    <circle
                      key={index}
                      cx={piece[0]?.[0]}
                      cy={piece[0]?.[1]}
                      r={4}
                      style={{ fill: color }}
                    />
                  ) : (
                    <path
                      key={index}
                      d={through(piece)}
                      fill="none"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      style={{ stroke: color }}
                    />
                  ),
                )}
                {(at !== null ? [at] : isAlone ? [lastPlace] : []).map(
                  (index) => {
                    const point = top[index];
                    return (
                      point && (
                        <circle
                          key={index}
                          cx={point[0]}
                          cy={point[1]}
                          r={4}
                          strokeWidth={2}
                          className="stroke-light-50 dark:stroke-dark-100"
                          style={{ fill: color }}
                        />
                      )
                    );
                  },
                )}
              </g>
            );
          })}
          {goal && (
            <g>
              <line
                x1={left}
                x2={width - RIGHT}
                y1={yOf(goal.value)}
                y2={yOf(goal.value)}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                className="stroke-light-950 dark:stroke-dark-950"
              />
              <text
                x={goalIsRight ? width - RIGHT : left + 4}
                y={yOf(goal.value) - 5}
                textAnchor={goalIsRight ? "end" : "start"}
                className="fill-light-950 stroke-light-50 stroke-[3px] font-medium [paint-order:stroke] dark:fill-dark-950 dark:stroke-dark-100"
              >
                {goal.label ?? t`Goal`} {showNumber(goal.value, local, how)}
              </text>
            </g>
          )}
          {valueTexts?.map((text, index) => {
            const isShown = isBar
              ? showsValues
              : index === lastPlace && labels.length > 1;
            const value = series[0]?.values[index];
            if (!isShown || !text || typeof value !== "number") return null;
            return (
              <text
                key={index}
                x={isBar ? xOf(index) : xOf(index) + 4}
                y={yOf(value) + (value < 0 ? 14 : isBar ? -5 : -10)}
                textAnchor={isBar ? "middle" : "end"}
                className="fill-neutral-900 stroke-light-50 stroke-[3px] font-medium [paint-order:stroke] dark:fill-dark-1000 dark:stroke-dark-100"
              >
                {text}
              </text>
            );
          })}
        </svg>
      )}
      {at !== null && (
        <Tip chart={chart} index={at} x={xOf(at)} width={width} />
      )}
    </div>
  );
}

/** Bars with room for long names. Only for values that aren't below zero. */
export function HorizontalBars({ chart }: { chart: Chart }) {
  const local = useLocalisation();
  const { labels, series, stacked, unit, goal } = chart;
  const totals = labels.map((_, index) =>
    series.reduce((sum, { values }) => sum + (values[index] ?? 0), 0),
  );
  const most =
    Math.max(
      ...(stacked
        ? totals
        : series.flatMap(({ values }) => values.map((value) => value ?? 0))),
      goal?.value ?? 0,
    ) || 1;
  const share = (value: number | null | undefined) =>
    `${((value ?? 0) / most) * 100}%`;
  const show = (value: number | null | undefined) =>
    typeof value === "number"
      ? showNumber(value, local, { unit, isShort: true })
      : "";
  const mark = goal && (
    <span
      aria-hidden="true"
      className="absolute -inset-y-1 border-l-[1.5px] border-dashed border-light-950 dark:border-dark-950"
      style={{ left: share(goal.value) }}
    />
  );
  return (
    <>
      <ul className="grid grid-cols-[minmax(3rem,max-content)_minmax(0,1fr)_max-content] items-center gap-x-3 gap-y-2.5">
        {labels.map((label, index) => (
          <li
            key={index}
            className="col-span-3 grid grid-cols-subgrid items-center"
          >
            <span
              className="max-w-[40cqw] truncate text-xs leading-5"
              title={label}
            >
              {showLabel(label, local)}
            </span>
            {stacked ? (
              <span className="relative flex h-4 gap-0.5">
                {series.map(
                  ({ label: part, values }, place) =>
                    !!values[index] && (
                      <span
                        key={place}
                        title={`${part}: ${show(values[index])}`}
                        className="h-full last:rounded-r-[4px]"
                        style={{
                          width: share(values[index]),
                          background: seriesColor(place),
                        }}
                      />
                    ),
                )}
                {mark}
              </span>
            ) : (
              <span className="relative flex flex-col gap-0.5">
                {series.map(({ label: part, values }, place) => (
                  <span
                    key={place}
                    title={`${part}: ${show(values[index])}`}
                    className={twMerge(
                      "h-4 rounded-r-[4px]",
                      series.length > 1 && "h-2.5",
                    )}
                    style={{
                      width: share(values[index]),
                      background: seriesColor(place),
                    }}
                  />
                ))}
                {mark}
              </span>
            )}
            <span className="text-right text-xs leading-none font-medium tabular-nums">
              {stacked || series.length === 1
                ? show(totals[index])
                : series.map(({ values }, place) => (
                    <span
                      key={place}
                      className="block h-2.5 leading-[0.625rem] not-first:mt-0.5"
                    >
                      {show(values[index])}
                    </span>
                  ))}
            </span>
          </li>
        ))}
      </ul>
      {goal && (
        <p className={twMerge(mutedClass, "mt-3")}>
          {goal.label ?? t`Goal`} {show(goal.value)}
        </p>
      )}
    </>
  );
}

const RADIUS = 78;
const THICK = 22;

function Donut({ chart, label }: { chart: Chart; label: string }) {
  const local = useLocalisation();
  const [at, setAt] = useState<number | null>(null);
  const values = (chart.series[0]?.values ?? []).map((value) => value ?? 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  const show = (value: number) =>
    showNumber(value, local, { unit: chart.unit, isShort: true });
  const percent = (value: number) =>
    showNumber(total ? Math.round((value / total) * 100) : 0, local, {
      unit: "%",
    });
  const round = 2 * Math.PI * (RADIUS - THICK / 2);
  const size = RADIUS * 2;
  const isOnlyOne = values.filter((value) => value > 0).length < 2;
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
      <div
        className="relative mx-auto shrink-0 @[24rem]/widget:mx-0"
        style={{ width: size }}
      >
        <svg
          width={size}
          height={size}
          role="img"
          aria-label={label}
          className="-rotate-90"
        >
          {values.map((value, place) => {
            if (value <= 0) return null;
            const before = values
              .slice(0, place)
              .reduce((sum, one) => sum + one, 0);
            const length = Math.max(
              (value / total) * round - (isOnlyOne ? 0 : GAP),
              1,
            );
            return (
              <circle
                key={place}
                cx={RADIUS}
                cy={RADIUS}
                r={RADIUS - THICK / 2}
                fill="none"
                strokeWidth={THICK}
                strokeDasharray={`${length} ${round - length}`}
                strokeDashoffset={-(before / total) * round}
                onPointerEnter={() => setAt(place)}
                onPointerLeave={() => setAt(null)}
                style={{
                  stroke: seriesColor(place),
                  opacity: at === null || at === place ? 1 : 0.35,
                }}
              />
            );
          })}
        </svg>
        <p className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center">
          <span className="text-xl leading-7 font-semibold">
            {show(at === null ? total : (values[at] ?? 0))}
          </span>
          <span
            className={twMerge(mutedClass, "max-w-full truncate leading-4")}
          >
            {at === null
              ? (chart.series[0]?.label ?? t`Total`)
              : showLabel(chart.labels[at] ?? "", local)}
          </span>
        </p>
      </div>
      <ul className="min-w-40 flex-1 space-y-1.5 text-xs leading-5">
        {chart.labels.map((name, place) => (
          <li
            key={place}
            onPointerEnter={() => setAt(place)}
            onPointerLeave={() => setAt(null)}
            className="flex items-center gap-2"
          >
            <Swatch place={place} />
            <span className="min-w-0 truncate">{showLabel(name, local)}</span>
            <span className="ml-auto pl-3 font-medium tabular-nums">
              {show(values[place] ?? 0)}
            </span>
            <span className="w-9 text-right text-light-900 tabular-nums dark:text-dark-900">
              {percent(values[place] ?? 0)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DataTable({ chart }: { chart: Chart }) {
  const local = useLocalisation();
  const cellClass = "px-3 py-1.5 text-right first:text-left first:pl-0";
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full border-collapse text-xs leading-5 tabular-nums">
        <thead>
          <tr className="text-light-900 dark:text-dark-900">
            <th className={cellClass} />
            {chart.series.map(({ label }, place) => (
              <th
                key={place}
                scope="col"
                className={twMerge(cellClass, "font-medium")}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.labels.map((label, index) => (
            <tr
              key={index}
              className="border-t border-light-400 dark:border-dark-400"
            >
              <th
                scope="row"
                className={twMerge(cellClass, "font-normal whitespace-nowrap")}
              >
                {showLabel(label, local, true)}
              </th>
              {chart.series.map(({ values }, place) => {
                const value = values[index];
                return (
                  <td key={place} className={cellClass}>
                    {typeof value === "number"
                      ? showNumber(value, local, { unit: chart.unit })
                      : "–"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {chart.goal && (
        <p className={twMerge(mutedClass, "mt-2")}>
          {chart.goal.label ?? t`Goal`}:{" "}
          {showNumber(chart.goal.value, local, { unit: chart.unit })}
        </p>
      )}
    </div>
  );
}

/** Fork addition. A chart, or the same numbers as a table. */
export default function ChartWidget({
  widget,
  isTable,
}: {
  widget: Chart;
  isTable: boolean;
}): ReactNode {
  const label = widget.title ?? t`Chart`;
  const isBelowZero = widget.series.some(({ values }) =>
    values.some((value) => (value ?? 0) < 0),
  );
  if (isTable) return <DataTable chart={widget} />;
  if (widget.kind === "donut") return <Donut chart={widget} label={label} />;
  return (
    <>
      <Legend chart={widget} />
      {widget.horizontal && !isBelowZero ? (
        <HorizontalBars chart={widget} />
      ) : (
        <Plot chart={widget} label={label} />
      )}
    </>
  );
}
