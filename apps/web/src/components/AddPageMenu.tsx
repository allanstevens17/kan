import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { twMerge } from "tailwind-merge";

import { menuContentClass, menuItemClass } from "~/components/menuStyles";
import { TabIcon } from "~/components/TabLink";

const itemClass = twMerge(menuItemClass, "items-start gap-2.5 py-2");

function Kind({
  type,
  name,
  hint,
}: {
  type: "page" | "file";
  name: string;
  hint: string;
}) {
  return (
    <>
      <TabIcon type={type} className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <span className="block font-medium">{name}</span>
        <span className="block text-[11px] text-light-900 dark:text-dark-900">
          {hint}
        </span>
      </span>
    </>
  );
}

/** Fork addition. The button that adds a page, or a file on GitHub as one. */
export default function AddPageMenu({
  label,
  className,
  onAddPage,
  onAddFile,
  children,
}: {
  label: string;
  className?: string;
  onAddPage: () => void;
  /** Not there without the right to. */
  onAddFile?: () => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={label}
        title={label}
        className={className}
      >
        {children}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="start"
        sideOffset={6}
        collisionPadding={8}
        className={twMerge(menuContentClass, "w-64")}
        // The new page's name has it.
        onCloseAutoFocus={(event) => event.preventDefault()}
        onKeyDown={(event) => event.stopPropagation()}
        onEscapeKeyDown={(event) => event.stopPropagation()}
      >
        <DropdownMenu.Item onSelect={onAddPage} className={itemClass}>
          <Kind type="page" name={t`Page`} hint={t`Text, tables and links`} />
        </DropdownMenu.Item>
        {onAddFile && (
          <DropdownMenu.Item onSelect={onAddFile} className={itemClass}>
            <Kind
              type="file"
              name={t`GitHub file`}
              hint={t`Markdown or text, read-only`}
            />
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
