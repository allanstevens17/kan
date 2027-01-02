import {
  HiOutlineCheckCircle,
  HiOutlineExclamationTriangle,
  HiOutlineLightBulb,
  HiOutlineXCircle,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";

import InlineText from "./InlineText";
import { mutedClass, toneTextClass } from "./styles";

const ICONS = {
  neutral: HiOutlineLightBulb,
  good: HiOutlineCheckCircle,
  warning: HiOutlineExclamationTriangle,
  bad: HiOutlineXCircle,
};
const fillClass = {
  neutral: "bg-light-200 dark:bg-dark-200",
  good: "bg-green-50 dark:bg-green-500/10",
  warning: "bg-amber-50 dark:bg-amber-500/10",
  bad: "bg-red-50 dark:bg-red-500/10",
};

/** Fork addition. The one thing to read first. */
export default function CalloutWidget({
  widget: { tone = "neutral", title, text, note },
}: {
  widget: WidgetOf<"callout">;
}) {
  const Icon = ICONS[tone];
  return (
    <div
      className={twMerge(
        "flex h-full min-w-0 gap-3 rounded-lg px-4 py-3.5",
        fillClass[tone],
      )}
    >
      <Icon
        aria-hidden="true"
        className={twMerge("mt-0.5 h-5 w-5 shrink-0", toneTextClass[tone])}
      />
      <div className="min-w-0 text-[0.875rem] leading-6">
        {title && <p className="font-semibold break-words">{title}</p>}
        <p>
          <InlineText>{text}</InlineText>
        </p>
        {note && <p className={twMerge(mutedClass, "mt-1")}>{note}</p>}
      </div>
    </div>
  );
}
