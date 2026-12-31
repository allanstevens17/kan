import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import {
  HiOutlineCalendar,
  HiOutlineTag,
  HiOutlineUser,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { SelectOption } from "~/components/SelectMenu";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import DateMenu from "~/components/DateMenu";
import SelectMenu from "~/components/SelectMenu";
import { useLocalisation } from "~/hooks/useLocalisation";
import { dueDateClass, formatDueDate } from "~/utils/dueDate";

// The properties of a card, as drawn on the card and in the form that creates
// one. What a change does is up to whoever shows them.

interface Option extends SelectOption {
  selected: boolean;
}

export function PropertyRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="w-[88px] shrink-0 py-1.5 text-[13px] leading-5 text-light-900 dark:text-dark-900">
        {label}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const valueClass =
  "flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-[13px] leading-5 text-light-1000 dark:text-dark-1000";
const editableClass =
  "hover:bg-light-200 data-[state=open]:bg-light-200 dark:hover:bg-dark-200 dark:data-[state=open]:bg-dark-200";

function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-light-900 dark:text-dark-900">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-light-800 dark:border-dark-800">
        {icon}
      </span>
      {children}
    </span>
  );
}

export function ListField({
  lists,
  onSelect,
  disabled,
}: {
  lists: Option[];
  onSelect: (key: string) => void;
  disabled?: boolean;
}) {
  const selected = lists.find((list) => list.selected);
  const value = <span className="truncate">{selected?.value}</span>;
  if (disabled) return <div className={valueClass}>{value}</div>;

  return (
    <SelectMenu
      options={lists}
      selectedKey={selected?.key ?? null}
      onSelect={onSelect}
      ariaLabel={t`Current list`}
      className={twMerge(valueClass, editableClass)}
    >
      {value}
    </SelectMenu>
  );
}

export function AssigneeField({
  options,
  onToggle,
  onInvite,
  disabled,
}: {
  /** The members and agents it can be given to. */
  options: (Option & { valueIcon: ReactNode })[];
  onToggle: (key: string, on: boolean) => void;
  onInvite?: () => void;
  disabled?: boolean;
}) {
  const selected = options.filter((option) => option.selected);
  const value = selected.length ? (
    <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
      {selected.map(({ key, value, valueIcon }) => (
        <span key={key} className="flex min-w-0 items-center gap-1.5">
          <span className="flex shrink-0">{valueIcon}</span>
          <span className="min-w-0 wrap-break-word">{value}</span>
        </span>
      ))}
    </span>
  ) : (
    <Empty icon={<HiOutlineUser className="h-3.5 w-3.5" />}>
      {t`No assignee`}
    </Empty>
  );
  if (disabled) return <div className={valueClass}>{value}</div>;

  return (
    <CheckboxDropdown
      items={options}
      handleSelect={(_, { key }) =>
        onToggle(key, !selected.some((option) => option.key === key))
      }
      handleCreate={onInvite}
      createNewItemLabel={t`Invite member`}
      ariaLabel={t`Assignees`}
    >
      <div className={twMerge(valueClass, editableClass)}>{value}</div>
    </CheckboxDropdown>
  );
}

export function DueDateField({
  dueDate,
  isDone = false,
  onChange,
  disabled,
}: {
  dueDate: Date | null;
  isDone?: boolean;
  onChange: (date: Date | null) => void;
  disabled?: boolean;
}) {
  const { dateLocale } = useLocalisation();
  const value = dueDate ? (
    <span
      className={twMerge(
        "flex items-center gap-2",
        dueDateClass(dueDate, isDone),
      )}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current">
        <HiOutlineCalendar className="h-3.5 w-3.5" />
      </span>
      {formatDueDate(dueDate, dateLocale)}
      {isDone && ` · ${t`Done`}`}
    </span>
  ) : (
    <Empty icon={<HiOutlineCalendar className="h-3.5 w-3.5" />}>
      {t`No due date`}
    </Empty>
  );
  if (disabled) return <div className={valueClass}>{value}</div>;

  return (
    <DateMenu
      date={dueDate}
      onChange={onChange}
      ariaLabel={t`Due date`}
      className={twMerge(valueClass, editableClass)}
    >
      {value}
    </DateMenu>
  );
}

export function LabelField({
  options,
  onToggle,
  onCreate,
  onEdit,
  disabled,
}: {
  options: Option[];
  onToggle: (key: string, on: boolean) => void;
  onCreate?: () => void;
  onEdit?: (key: string) => void;
  disabled?: boolean;
}) {
  const selected = options.filter((option) => option.selected);
  const value = selected.length ? (
    <span className="flex min-w-0 flex-wrap gap-1.5">
      {selected.map(({ key, value, leftIcon }) => (
        <span
          key={key}
          className="flex min-w-0 items-center gap-1.5 rounded-full bg-light-300 px-2.5 py-0.5 text-xs leading-5 dark:bg-dark-400"
        >
          <span className="flex shrink-0">{leftIcon}</span>
          <span className="truncate">{value}</span>
        </span>
      ))}
    </span>
  ) : (
    <Empty icon={<HiOutlineTag className="h-3.5 w-3.5" />}>
      {t`No labels`}
    </Empty>
  );
  if (disabled) return <div className={valueClass}>{value}</div>;

  return (
    <CheckboxDropdown
      items={options}
      handleSelect={(_, { key }) =>
        onToggle(key, !selected.some((option) => option.key === key))
      }
      handleEdit={onEdit}
      handleCreate={onCreate}
      createNewItemLabel={t`Create new label`}
      ariaLabel={t`Labels`}
    >
      <div className={twMerge(valueClass, editableClass)}>{value}</div>
    </CheckboxDropdown>
  );
}
