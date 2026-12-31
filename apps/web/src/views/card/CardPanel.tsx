import { t } from "@lingui/core/macro";
import { useEffect, useRef } from "react";

import CardDetail from "./CardDetail";

// Menus, date pickers and dialogs: a press beside one, or Esc, is for it.
const isOverlayOpen = () =>
  !!document.querySelector(
    '[role="menu"], [role="dialog"]:not([data-card-panel])',
  );

const isEditable = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement &&
  (element.isContentEditable || element.matches("input, textarea"));

/**
 * A card in a panel over the right of its board, which stays usable. Fills the
 * screen on a phone. It has to sit in an element with `data-card-panel-area`:
 * a click on anything there that isn't a control closes it.
 */
export default function CardPanel({
  cardPublicId,
  isTemplate,
  pageHref,
  onClose,
}: {
  cardPublicId: string;
  isTemplate?: boolean;
  /** The card on a page of its own. */
  pageHref: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const panel = panelRef.current;
    const area = panel?.closest("[data-card-panel-area]");
    if (!panel || !area) return;

    // Leaving a field saves it, and dragging the board doesn't take the focus.
    const leave = () => {
      const { activeElement } = document;
      if (isEditable(activeElement)) activeElement.blur();
    };

    let press: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      press =
        event.button === 0 &&
        area.contains(target) &&
        !panel.contains(target) &&
        !target.closest("a, button, input, textarea, [data-card-id]") &&
        !isOverlayOpen()
          ? { x: event.clientX, y: event.clientY }
          : null;
    };
    const onClick = (event: MouseEvent) => {
      if (!press) return;
      // Dragging the board sideways ends in a click too.
      const isStill =
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5;
      press = null;
      if (!isStill) return;
      // Only that: a day of the calendar would start a new card.
      event.stopPropagation();
      leave();
      close.current();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (isOverlayOpen()) return;
      // The first Esc leaves what is being typed, the next one the card.
      if (isEditable(document.activeElement)) leave();
      else close.current();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t`Card`}
      data-card-panel
      className="card-panel fixed inset-0 z-40 border-light-400 md:absolute md:left-auto md:z-20 md:w-[46%] md:max-w-[760px] md:min-w-[min(480px,100%)] md:border-l md:shadow-[-12px_0_32px_-12px_rgb(0_0_0/0.18)] dark:border-dark-400 dark:md:shadow-[-12px_0_32px_-12px_rgb(0_0_0/0.7)]"
    >
      <CardDetail
        key={cardPublicId}
        cardPublicId={cardPublicId}
        variant="panel"
        isTemplate={isTemplate}
        resizeHref={pageHref}
        onClose={onClose}
      />
    </div>
  );
}
