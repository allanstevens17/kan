import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";

import { useLocalisation } from "~/hooks/useLocalisation";
import { mutedClass, toneDotClass } from "./styles";
import { showNumber, withUnit } from "./widgetText";

/** Fork addition. */
export default function ListWidget({ widget }: { widget: WidgetOf<"list"> }) {
  const local = useLocalisation();
  return (
    <ul className="divide-y divide-light-400 dark:divide-dark-400">
      {widget.items.map(({ title, note, value, unit, tag, url }, index) => (
        <li
          key={index}
          className="flex items-baseline gap-3 py-2 first:pt-0 last:pb-0"
        >
          <div className="min-w-0 flex-1">
            <p className="leading-6 font-medium break-words">
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium! text-inherit! underline decoration-light-700 underline-offset-2 hover:decoration-current dark:decoration-dark-700"
                >
                  {title}
                </a>
              ) : (
                title
              )}
            </p>
            {note && (
              <p className={twMerge(mutedClass, "break-words")}>{note}</p>
            )}
          </div>
          {value !== undefined && (
            <span className="shrink-0 font-medium tabular-nums">
              {typeof value === "number"
                ? showNumber(value, local, { unit })
                : withUnit(value, unit)}
            </span>
          )}
          {tag && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-light-300 px-2 py-0.5 text-xs leading-5 dark:bg-dark-300">
              <span
                aria-hidden="true"
                className={twMerge(
                  "h-1.5 w-1.5 rounded-full",
                  toneDotClass[tag.tone ?? "neutral"],
                )}
              />
              {tag.text}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
