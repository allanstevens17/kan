import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { HiXMark } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { TreePage } from "../tree";
import Button from "~/components/Button";
import Input from "~/components/Input";
import { TabIcon, tabName } from "~/components/TabLink";
import { useModal } from "~/providers/modal";
import { branchOf, toRows } from "../tree";

const INDENT_PX = 18;

/** Fork addition. Chooses which page another one goes under. */
export default function PlacePicker({
  title,
  intro,
  pages,
  movingId,
  current = null,
  onMove,
}: {
  title: string;
  intro?: React.ReactNode;
  pages: TreePage[];
  /** One of them, which can't go under itself. */
  movingId?: string;
  /** What it is under now. */
  current?: string | null;
  /** What it throws is told by whoever does it. */
  onMove: (parentPublicId: string | null) => Promise<unknown> | void;
}) {
  const { closeModal } = useModal();
  const [parent, setParent] = useState(current);
  const [query, setQuery] = useState("");
  const [isMoving, setIsMoving] = useState(false);

  // So what it is under now shows from the start.
  const list = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector("input:checked")
      ?.closest("label")
      ?.scrollIntoView({ block: "center" });
  }, []);

  const own = movingId
    ? new Set(branchOf(pages, movingId).map(({ publicId }) => publicId))
    : undefined;
  const words = query.trim().toLowerCase();
  const rows = toRows(pages.filter(({ publicId }) => !own?.has(publicId)))
    .filter(({ page }) => tabName(page).toLowerCase().includes(words))
    // Without the pages above it, a level says nothing.
    .map((row) => (words ? { ...row, depth: 0 } : row));

  const option = (
    publicId: string | null,
    name: string,
    depth = 0,
    icon?: React.ReactNode,
  ) => (
    <label
      key={publicId}
      style={{ paddingLeft: 12 + depth * INDENT_PX }}
      className={twMerge(
        "flex cursor-pointer items-center gap-2 rounded-md py-1.5 pr-3 text-[13px] text-neutral-900 hover:bg-light-200 has-focus-visible:ring-2 has-focus-visible:ring-light-700 dark:text-dark-1000 dark:hover:bg-dark-300 dark:has-focus-visible:ring-dark-700",
        parent === publicId && "bg-light-300 font-medium dark:bg-dark-400",
      )}
    >
      <input
        type="radio"
        name="place"
        checked={parent === publicId}
        onChange={() => setParent(publicId)}
        className="sr-only"
      />
      {icon}
      <span className="truncate">{name}</span>
    </label>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (isMoving) return;
        setIsMoving(true);
        Promise.resolve(onMove(parent)).then(closeModal, () =>
          setIsMoving(false),
        );
      }}
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="min-w-0 text-sm font-semibold break-words text-neutral-900 dark:text-dark-1000">
          {title}
        </h2>
        <button
          type="button"
          aria-label={t`Close`}
          className="rounded-md p-1 hover:bg-light-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700"
          onClick={closeModal}
        >
          <HiXMark size={16} className="text-light-900 dark:text-dark-900" />
        </button>
      </div>
      {intro && (
        <div className="space-y-2 px-5 pb-3 text-[13px] text-light-950 dark:text-dark-950">
          {intro}
        </div>
      )}
      {pages.length > 8 && (
        <div className="px-5 pb-2">
          <Input
            aria-label={t`Find a page`}
            placeholder={t`Find a page`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      <p
        id="put-under"
        className="px-5 pb-1 text-xs font-medium text-light-900 dark:text-dark-900"
      >
        {t`Put it under`}
      </p>
      <fieldset
        ref={list}
        aria-labelledby="put-under"
        className="max-h-[min(340px,40vh)] overflow-y-auto overscroll-contain px-3 pb-2"
      >
        {!words && option(null, t`At the top, under no other page`)}
        {rows.map(({ page, depth }) =>
          option(
            page.publicId,
            tabName(page),
            depth,
            <TabIcon
              type={page.type}
              className="h-3.5 w-3.5 shrink-0 text-light-900 dark:text-dark-900"
            />,
          ),
        )}
        {words && !rows.length && (
          <p className="px-3 py-2 text-[13px] text-light-900 dark:text-dark-900">
            {t`No page has that in its name.`}
          </p>
        )}
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-light-400 px-5 py-4 dark:border-dark-400">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={closeModal}
        >
          {t`Cancel`}
        </Button>
        <Button type="submit" size="sm" isLoading={isMoving}>
          {t`Move`}
        </Button>
      </div>
    </form>
  );
}
