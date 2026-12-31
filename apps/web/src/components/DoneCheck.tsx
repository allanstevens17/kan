import { t } from "@lingui/core/macro";
import { HiCheck } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

const sizes = {
  sm: { circle: "h-4 w-4", icon: "h-2.5 w-2.5" },
  md: { circle: "h-[22px] w-[22px]", icon: "h-3.5 w-3.5" },
};

/**
 * The round check that marks a card done. Without `onToggle` it only shows
 * that a card is.
 */
export default function DoneCheck({
  isDone,
  onToggle,
  size = "md",
  title,
  className,
}: {
  isDone: boolean;
  onToggle?: () => void;
  size?: keyof typeof sizes;
  title?: string;
  className?: string;
}) {
  if (!onToggle && !isDone) return null;

  const circleClass = twMerge(
    "flex shrink-0 items-center justify-center rounded-full border transition-colors",
    sizes[size].circle,
    isDone
      ? "border-green-600 bg-green-600 text-white"
      : "border-light-800 text-transparent group-hover/done:border-green-600 group-hover/done:text-green-600 dark:border-dark-800 dark:group-hover/done:border-green-500 dark:group-hover/done:text-green-500",
  );
  const icon = <HiCheck className={sizes[size].icon} strokeWidth={1.5} />;

  if (!onToggle)
    return (
      <span
        role="img"
        aria-label={t`Done`}
        title={title}
        className={twMerge(circleClass, className)}
      >
        {icon}
      </span>
    );

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isDone}
      aria-label={isDone ? t`Mark not done` : t`Mark done`}
      title={title ?? (isDone ? t`Mark not done` : t`Mark done`)}
      onClick={(e) => {
        // It can sit in a link to the card.
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={twMerge(
        // Easier to hit than it looks.
        "group/done relative shrink-0 cursor-pointer rounded-full after:absolute after:-inset-1.5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-green-600",
        className,
      )}
    >
      <span className={circleClass}>{icon}</span>
    </button>
  );
}
