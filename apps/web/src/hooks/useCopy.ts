import { t } from "@lingui/core/macro";

import { usePopup } from "~/providers/popup";

/** Fork addition: copies text and says so. */
export function useCopy() {
  const { showPopup } = usePopup();

  return async (text: string, done: { header: string; message: string }) => {
    try {
      await navigator.clipboard.writeText(text);
      showPopup({ ...done, icon: "success" });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy`,
        message: t`Please try again.`,
        icon: "error",
      });
    }
  };
}
