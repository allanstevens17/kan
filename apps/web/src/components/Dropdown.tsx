import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { twMerge } from "tailwind-merge";

import type { MenuEntry } from "~/components/MenuEntries";
import MenuEntries from "~/components/MenuEntries";
import { menuContentClass } from "~/components/menuStyles";

export default function Dropdown({
  items,
  children,
  disabled,
  ariaLabel,
  menuGap = "sm",
  align = "end",
  buttonClassName,
}: {
  /** In groups, a line is drawn between them. */
  items: MenuEntry[] | MenuEntry[][];
  children: React.ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  menuGap?: "sm" | "md";
  align?: "start" | "end";
  buttonClassName?: string;
}) {
  return (
    // The menu renders in place, so this wrapper keeps it out of the parent's layout.
    <div className="inline-block">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger
          disabled={disabled}
          aria-label={ariaLabel}
          className={twMerge(
            "flex h-7 w-7 items-center justify-center rounded-[5px] hover:bg-light-200 focus:outline-hidden dark:hover:bg-dark-200",
            buttonClassName,
          )}
        >
          {children}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          align={align}
          sideOffset={menuGap === "sm" ? 4 : 8}
          collisionPadding={8}
          className={menuContentClass}
          onKeyDown={(e) => e.stopPropagation()}
          onEscapeKeyDown={(e) => e.stopPropagation()}
        >
          <MenuEntries
            items={items}
            Item={DropdownMenu.Item}
            Separator={DropdownMenu.Separator}
          />
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
}
