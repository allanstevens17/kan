import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { addDays, startOfDay, startOfWeek } from "date-fns";
import { useState } from "react";
import { twMerge } from "tailwind-merge";

import DateSelector from "~/components/DateSelector";
import { menuContentClass } from "~/components/menuStyles";
import { useWorkspace } from "~/providers/workspace";

const shortcutClass =
  "flex-1 cursor-pointer rounded-md border border-light-300 px-2 py-1 text-xs whitespace-nowrap text-light-1000 hover:bg-light-200 dark:border-dark-500 dark:text-dark-950 dark:hover:bg-dark-400";

/** A date that is set as soon as it is picked. */
export default function DateMenu({
  date,
  onChange,
  ariaLabel,
  align = "start",
  className,
  children,
}: {
  date: Date | null;
  onChange: (date: Date | null) => void;
  ariaLabel: string;
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}) {
  const { workspace } = useWorkspace();
  const [open, setOpen] = useState(false);

  const pick = (next: Date | null) => {
    setOpen(false);
    if (next?.getTime() !== date?.getTime()) onChange(next);
  };

  const today = startOfDay(new Date());
  const shortcuts = [
    { label: t`Today`, value: today },
    { label: t`Tomorrow`, value: addDays(today, 1) },
    {
      label: t`Next week`,
      value: addDays(
        startOfWeek(today, { weekStartsOn: workspace.weekStartDay }),
        7,
      ),
    },
  ];

  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger
        type="button"
        aria-label={ariaLabel}
        className={twMerge(
          "cursor-pointer text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700",
          className,
        )}
      >
        {children}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        role="dialog"
        aria-label={ariaLabel}
        align={align}
        sideOffset={4}
        collisionPadding={8}
        className={twMerge(menuContentClass, "w-auto p-0")}
        onEscapeKeyDown={(e) => e.stopPropagation()}
      >
        {/* Not a list of items, so the menu's own keys stay out of it. */}
        <div onKeyDown={(e) => e.stopPropagation()}>
          <div className="flex gap-1.5 px-3 pt-3">
            {shortcuts.map(({ label, value }) => (
              <button
                key={label}
                type="button"
                className={shortcutClass}
                onClick={() => pick(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <DateSelector
            selectedDate={date}
            onDateSelect={(next) => pick(next ?? null)}
            weekStartsOn={workspace.weekStartDay}
          />
          {date && (
            <div className="flex px-3 pb-3">
              <button
                type="button"
                className={shortcutClass}
                onClick={() => pick(null)}
              >
                {t`Remove due date`}
              </button>
            </div>
          )}
        </div>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
