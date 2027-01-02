import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import {
  getGetForYouPeopleQueryKey,
  useGetForYou,
} from "@kan/api-client/hooks";

import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import { PageSheet, PageSkeleton } from "~/views/board/components/PageView";

/**
 * Fork addition. The address of your own area in the workspace you are in. The
 * area itself works like a board, so this only leads there.
 */
export default function ForYouView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  const { isOpen, modalContentType } = useModal();
  const { data: area, isError } = useGetForYou(workspace.publicId, undefined, {
    query: {
      enabled: !!workspace.publicId,
      select: (res) => res.data.boardPublicId,
    },
  });

  useEffect(() => {
    if (area) {
      // It may have been made just now.
      void queryClient.invalidateQueries({
        queryKey: getGetForYouPeopleQueryKey(workspace.publicId),
      });
      void router.replace(`/boards/${area}`);
    } else if (isError) void router.replace("/boards");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, isError]);

  return (
    <>
      <PageHead title={`${t`For you`} | ${workspace.name}`} />
      <div className="flex h-full flex-col pt-14">
        <PageSheet>
          <PageSkeleton />
        </PageSheet>
      </div>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
      >
        <NewWorkspaceForm />
      </Modal>
    </>
  );
}
