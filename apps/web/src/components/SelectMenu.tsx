import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { HiCheck } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import {
  menuContentClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";

export interface SelectOption {
  key: string;
  value: string;
  leftIcon?: ReactNode;
}

/** Picks one of several. It closes on a choice, unlike CheckboxDropdown. */
export default function SelectMenu({
  options,
  selectedKey,
  onSelect,
  onClear,
  clearLabel,
  ariaLabel,
  align = "start",
  className,
  children,
}: {
  options: SelectOption[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  ariaLabel: string;
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root modal={false}>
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
        align={align}
        sideOffset={4}
        collisionPadding={8}
        className={twMerge(
          menuContentClass,
          "max-h-[min(350px,var(--radix-popper-available-height))]",
        )}
        onKeyDown={(e) => e.stopPropagation()}
        onEscapeKeyDown={(e) => e.stopPropagation()}
      >
        <DropdownMenu.RadioGroup
          value={selectedKey ?? ""}
          onValueChange={(key) => key !== selectedKey && onSelect(key)}
        >
          {options.map(({ key, value, leftIcon }) => (
            <DropdownMenu.RadioItem
              key={key}
              value={key}
              className={menuItemClass}
            >
              {leftIcon}
              <span className="truncate">{value}</span>
              <DropdownMenu.ItemIndicator className="ml-auto">
                <HiCheck className="h-3.5 w-3.5" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
        {selectedKey && onClear && (
          <>
            <DropdownMenu.Separator className={menuSeparatorClass} />
            <DropdownMenu.Item className={menuItemClass} onSelect={onClear}>
              {clearLabel}
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
