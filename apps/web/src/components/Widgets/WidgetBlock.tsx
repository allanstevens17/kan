import type { CSSProperties } from "react";
import { t } from "@lingui/core/macro";
import { useMemo, useState } from "react";
import { HiOutlineChartBar, HiOutlineTableCells } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { Widget } from "@kan/shared/widgets";
import { parseWidget, widgetsOf } from "@kan/shared/widgets";

import CalloutWidget from "./CalloutWidget";
import CardsWidget from "./CardsWidget";
import ChartWidget from "./ChartWidget";
import { EmbedWidget, HtmlWidget } from "./FrameWidgets";
import ListWidget from "./ListWidget";
import { AudioWidget, PicturesWidget, VideoWidget } from "./MediaWidgets";
import NumbersWidget from "./NumbersWidget";
import { boxClass, mutedClass } from "./styles";

function Shown({ widget, isTable }: { widget: Widget; isTable: boolean }) {
  switch (widget.type) {
    case "numbers":
      return <NumbersWidget widget={widget} />;
    case "chart":
      return <ChartWidget widget={widget} isTable={isTable} />;
    case "list":
      return <ListWidget widget={widget} />;
    case "callout":
      return <CalloutWidget widget={widget} />;
    case "cards":
      return <CardsWidget widget={widget} />;
    case "pictures":
      return <PicturesWidget widget={widget} />;
    case "video":
      return <VideoWidget widget={widget} />;
    case "audio":
      return <AudioWidget widget={widget} />;
    case "embed":
      return <EmbedWidget widget={widget} />;
    case "html":
      return <HtmlWidget widget={widget} />;
  }
}

/** These are seen best without a box around them. */
const isBare = ({ type }: Widget) =>
  type === "pictures" ||
  type === "video" ||
  type === "embed" ||
  type === "html";

function One({ widget }: { widget: Widget }) {
  const [isTable, setIsTable] = useState(false);
  const { title, note } = widget;
  // It is a box of its own.
  if (widget.type === "callout")
    return <Shown widget={widget} isTable={false} />;
  const canBeTable = widget.type === "chart";
  const TableIcon = isTable ? HiOutlineChartBar : HiOutlineTableCells;
  const tableLabel = isTable ? t`Show the chart` : t`Show the numbers`;
  const isNumbers = widget.type === "numbers";
  const bare = isBare(widget);
  return (
    <section
      aria-label={title}
      className={twMerge(
        "@container/widget flex h-full flex-col",
        !bare && boxClass,
        !bare && !isNumbers && "px-4 py-3.5",
      )}
    >
      {(title ?? note ?? canBeTable) && (
        <header
          className={twMerge(
            "flex items-start gap-2",
            isNumbers
              ? "border-b border-light-400 px-4 py-2.5 dark:border-dark-400"
              : "mb-3",
          )}
        >
          <div className="min-w-0 flex-1">
            {title && (
              <h3 className="text-[0.875rem] leading-6 font-semibold break-words">
                {title}
              </h3>
            )}
            {note && (
              <p className={twMerge(mutedClass, "break-words")}>{note}</p>
            )}
          </div>
          {canBeTable && (
            <button
              type="button"
              aria-label={tableLabel}
              title={tableLabel}
              onClick={() => setIsTable(!isTable)}
              className="-mt-0.5 -mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-light-900 outline-hidden hover:bg-light-300 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700"
            >
              <TableIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </header>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <Shown widget={widget} isTable={isTable} />
      </div>
    </section>
  );
}

/** Fork addition. What a widget block in a page's text shows. */
export default function WidgetBlock({ source }: { source: string }) {
  const { block, problem } = useMemo(() => parseWidget(source), [source]);
  if (!block)
    return (
      <div className={twMerge(boxClass, "px-4 py-3.5 text-sm")}>
        <p className="font-medium">{t`This widget can't be shown`}</p>
        <p className={twMerge(mutedClass, "break-words")}>{problem}</p>
      </div>
    );
  const widgets = widgetsOf(block);
  const columns = widgets
    .map(({ span = 1 }) => `minmax(0,${span}fr)`)
    .join(" ");
  return (
    <div className="widgets @container/row text-left text-sm text-neutral-900 dark:text-dark-1000">
      <div
        className={twMerge(
          "grid grid-cols-[minmax(0,1fr)] gap-3",
          // A box as high as a phone beside it would be mostly empty.
          widgets.some(isBare) && "items-start",
          widgets.length > 1 && "@[40rem]/row:grid-cols-(--columns)",
          widgets.length > 2 &&
            "@[40rem]/row:grid-cols-2 @[56rem]/row:grid-cols-(--columns)",
        )}
        style={{ "--columns": columns } as CSSProperties}
      >
        {widgets.map((widget, place) => (
          <One key={place} widget={widget} />
        ))}
      </div>
    </div>
  );
}
