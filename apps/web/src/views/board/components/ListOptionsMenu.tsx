import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  HiCheck,
  HiEllipsisHorizontal,
  HiOutlineCheckCircle,
  HiOutlineHashtag,
  HiOutlineSquaresPlus,
  HiOutlineTrash,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { ListColour } from "@kan/shared/constants";
import { listColours } from "@kan/shared/constants";

import {
  menuContentClass,
  menuDangerClass,
  menuIconSlotClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";
import { listColourStyles } from "~/utils/listColours";

// Fork addition: the list's own menu, with its colour and what its cards show.

const colourName = (colour: ListColour) => {
  switch (colour) {
    case "yellow":
      return t`Yellow`;
    case "orange":
      return t`Orange`;
    case "red":
      return t`Red`;
    case "pink":
      return t`Pink`;
    case "purple":
      return t`Purple`;
    case "blue":
      return t`Blue`;
    case "teal":
      return t`Teal`;
    case "green":
      return t`Green`;
    case "brown":
      return t`Brown`;
  }
};

const swatchClass =
  "relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full outline-hidden ring-offset-2 ring-offset-white data-highlighted:ring-2 data-highlighted:ring-light-800 dark:ring-offset-dark-300 dark:data-highlighted:ring-dark-900";

function DisplaySetting({
  icon,
  label,
  checked,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <DropdownMenu.CheckboxItem
      checked={checked}
      onCheckedChange={onChange}
      className={menuItemClass}
    >
      <span className={menuIconSlotClass}>{icon}</span>
      <span className="flex-1">{label}</span>
      <DropdownMenu.ItemIndicator>
        <HiCheck
          className="h-3.5 w-3.5 text-light-1000 dark:text-dark-1000"
          aria-hidden="true"
        />
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}

export default function ListOptionsMenu({
  colour,
  showCardId,
  showDone,
  canEdit,
  onColourChange,
  onShowCardIdChange,
  onShowDoneChange,
  onAddCard,
  onDelete,
}: {
  colour: ListColour | null;
  showCardId: boolean;
  showDone: boolean;
  canEdit: boolean;
  onColourChange: (colour: ListColour | null) => void;
  onShowCardIdChange: (showCardId: boolean) => void;
  onShowDoneChange: (showDone: boolean) => void;
  onAddCard?: () => void;
  onDelete?: () => void;
}) {
  if (!canEdit && !onAddCard && !onDelete) return null;

  return (
    <div className="relative mr-1 inline-block">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger
          aria-label={t`List options`}
          className="flex h-6 w-6 items-center justify-center rounded-[5px] hover:bg-black/5 focus:outline-hidden dark:hover:bg-white/10"
        >
          <HiEllipsisHorizontal className="h-4 w-4 text-light-800 dark:text-dark-900" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className={menuContentClass}
          onKeyDown={(e) => e.stopPropagation()}
          onEscapeKeyDown={(e) => e.stopPropagation()}
        >
          {canEdit && (
            <>
              <DropdownMenu.Label className="px-2.5 pt-1.5 pb-2 text-[11px] text-light-900 dark:text-dark-900">
                {t`List color`}
              </DropdownMenu.Label>
              <DropdownMenu.Group
                aria-label={t`List color`}
                className="grid grid-cols-5 justify-items-center gap-y-2 px-2 pb-2.5"
              >
                <DropdownMenu.Item
                  aria-label={t`No color`}
                  onSelect={() => onColourChange(null)}
                  className={twMerge(
                    swatchClass,
                    "overflow-hidden border border-light-600 bg-white dark:border-dark-600 dark:bg-dark-100",
                  )}
                >
                  {colour === null ? (
                    <HiCheck
                      className="h-3.5 w-3.5 text-light-1000 dark:text-dark-1000"
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="absolute h-px w-8 rotate-[-45deg] bg-red-400"
                    />
                  )}
                </DropdownMenu.Item>
                {listColours.map((option) => (
                  <DropdownMenu.Item
                    key={option}
                    aria-label={colourName(option)}
                    onSelect={() => onColourChange(option)}
                    className={twMerge(
                      swatchClass,
                      listColourStyles[option].swatch,
                    )}
                  >
                    {colour === option && (
                      <HiCheck
                        className="h-3.5 w-3.5 text-white"
                        aria-hidden="true"
                      />
                    )}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Group>
              <div className={menuSeparatorClass} />
            </>
          )}
          {onAddCard && (
            <DropdownMenu.Item onSelect={onAddCard} className={menuItemClass}>
              <span className={menuIconSlotClass}>
                <HiOutlineSquaresPlus />
              </span>
              {t`Add a card`}
            </DropdownMenu.Item>
          )}
          {canEdit && (
            <>
              <DisplaySetting
                icon={<HiOutlineCheckCircle />}
                label={t`Show check circle`}
                checked={showDone}
                onChange={onShowDoneChange}
              />
              <DisplaySetting
                icon={<HiOutlineHashtag />}
                label={t`Show card ID`}
                checked={showCardId}
                onChange={onShowCardIdChange}
              />
            </>
          )}
          {onDelete && (
            <>
              {(canEdit || onAddCard) && <div className={menuSeparatorClass} />}
              <DropdownMenu.Item
                onSelect={onDelete}
                className={twMerge(menuItemClass, menuDangerClass)}
              >
                <span className={menuIconSlotClass}>
                  <HiOutlineTrash />
                </span>
                {t`Delete list`}
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
}
