import type * as ContextMenu from "@radix-ui/react-context-menu";
import type * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Fragment } from "react";
import { twMerge } from "tailwind-merge";

import {
  menuDangerClass,
  menuIconSlotClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";

export interface MenuEntry {
  label: string;
  action?: () => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  /** Takes something away, so it is red. */
  isDanger?: boolean;
  className?: string;
}

const isGrouped = (
  items: MenuEntry[] | MenuEntry[][],
): items is MenuEntry[][] => Array.isArray(items[0]);

/** What a menu offers, whether it opens from a button or with a right-click. */
export default function MenuEntries({
  items,
  Item,
  Separator,
}: {
  items: MenuEntry[] | MenuEntry[][];
  Item: typeof DropdownMenu.Item | typeof ContextMenu.Item;
  Separator: typeof DropdownMenu.Separator | typeof ContextMenu.Separator;
}) {
  const groups = (isGrouped(items) ? items : [items]).filter(
    (group) => group.length > 0,
  );
  return groups.map((group, index) => (
    <Fragment key={index}>
      {index > 0 && <Separator className={menuSeparatorClass} />}
      {group.map((item, index) => (
        <Item
          key={index}
          disabled={item.disabled ?? !item.action}
          onSelect={item.action}
          className={twMerge(
            menuItemClass,
            item.isDanger && menuDangerClass,
            item.className,
          )}
        >
          {item.icon && <span className={menuIconSlotClass}>{item.icon}</span>}
          {item.label}
        </Item>
      ))}
    </Fragment>
  ));
}
