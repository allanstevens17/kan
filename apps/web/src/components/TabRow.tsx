import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { HiChevronLeft, HiChevronRight } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

/**
 * Fork addition. Tabs on one line. When they don't all fit, the row scrolls,
 * and an arrow at either edge shows that there are more.
 */
export default function TabRow({
  openTabId,
  children,
  after,
}: {
  openTabId: string | undefined;
  children: ReactNode;
  /** Stays in sight, right after the last tab. */
  after?: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState({ left: false, right: false });

  const update = () => {
    if (!row.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = row.current;
    const left = scrollLeft > 1;
    const right = scrollLeft + clientWidth < scrollWidth - 1;
    setHasMore((now) =>
      now.left === left && now.right === right ? now : { left, right },
    );
  };

  // Tabs are added, renamed and removed without the row itself changing size.
  useEffect(update);

  useEffect(() => {
    const element = row.current;
    if (!element) return;
    // The open tab, or the one being named, stays in sight, also when the row gets narrower.
    const observer = new ResizeObserver(() => {
      element
        .querySelector('input, [aria-current="page"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
      update();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [openTabId]);

  const arrow = (side: "left" | "right") => {
    const Icon = side === "left" ? HiChevronLeft : HiChevronRight;
    return (
      <button
        type="button"
        // With the keyboard, moving to a tab brings it into view by itself.
        tabIndex={-1}
        aria-label={side === "left" ? t`Earlier tabs` : t`More tabs`}
        onClick={() => {
          if (!row.current) return;
          const step = row.current.clientWidth * 0.7;
          row.current.scrollBy({
            left: side === "left" ? -step : step,
            behavior: "smooth",
          });
        }}
        className={twMerge(
          "absolute inset-y-0.5 flex w-6 items-center justify-center rounded-md text-light-900 hover:bg-light-200 hover:text-light-1000 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000",
          side === "left" ? "left-0" : "right-0",
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  };

  return (
    <nav aria-label={t`Tabs`} className="flex min-w-0 items-center gap-1">
      <div className="relative -mx-1 min-w-0">
        <div
          ref={row}
          onScroll={update}
          className={twMerge(
            "scrollbar-none flex scroll-px-8 items-center gap-1 overflow-x-auto px-1 py-0.5",
            // The tabs fade out under the arrows.
            hasMore.left &&
              "mask-l-from-[calc(100%-3rem)] mask-l-to-[calc(100%-1.5rem)]",
            hasMore.right &&
              "mask-r-from-[calc(100%-3rem)] mask-r-to-[calc(100%-1.5rem)]",
          )}
        >
          {children}
        </div>
        {hasMore.left && arrow("left")}
        {hasMore.right && arrow("right")}
      </div>
      {after}
    </nav>
  );
}
