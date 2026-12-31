import { t } from "@lingui/core/macro";
import { HiOutlinePaperClip } from "react-icons/hi";

export default function FileDropOverlay() {
  return (
    <div className="absolute inset-2 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-indigo-500 bg-light-50/90 dark:bg-dark-50/90">
      <p className="flex items-center gap-2 text-[14px] font-medium text-light-1000 dark:text-dark-1000">
        <HiOutlinePaperClip className="h-5 w-5" />
        {t`Drop files to attach them`}
      </p>
    </div>
  );
}
