import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";

/** Fork addition. A title, which saves when left. Enter leaves it. */
export default function TitleField({
  title,
  label,
  maxLength,
  canEdit,
  className,
  onSave,
}: {
  title: string;
  label: string;
  maxLength: number;
  canEdit: boolean;
  className?: string;
  onSave: (title: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Null unless it is being changed, so other people's changes come through.
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? title;

  const save = (next: string | null) => {
    const trimmed = next?.replace(/\s+/g, " ").trim();
    if (trimmed && trimmed !== title) onSave(trimmed);
  };

  // The browser's Back takes it away without it losing focus first.
  const latest = useRef({ draft, save });
  useEffect(() => {
    latest.current = { draft, save };
  });
  useEffect(() => () => latest.current.save(latest.current.draft), []);

  // As tall as its text, whichever way that wraps.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const fit = () => {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      fit();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      readOnly={!canEdit}
      aria-label={label}
      maxLength={maxLength}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        save(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      className={twMerge(
        "-mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-md border border-transparent bg-transparent px-2 py-0.5 text-[22px] leading-[30px] font-bold tracking-tight wrap-anywhere text-light-1000 focus:ring-0 dark:text-dark-1000",
        canEdit
          ? "hover:border-light-600 focus:border-light-800 dark:hover:border-dark-600 dark:focus:border-dark-800"
          : "cursor-default focus:border-transparent",
        className,
      )}
    />
  );
}
