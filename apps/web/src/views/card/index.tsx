import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useEffect } from "react";

import { useGetCard } from "@kan/api-client/hooks";

import FeedbackModal from "~/components/FeedbackModal";
import { LabelForm } from "~/components/LabelForm";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import { EditYouTubeModal } from "~/components/YouTubeEmbed/EditYouTubeModal";
import { useBoardEvents } from "~/hooks/useBoardEvents";
import { useAreas } from "~/hooks/useForYou";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import { getApiErrorStatus } from "~/utils/apiError";
import { boardUrlWithCard, getBoardReturnUrl } from "~/utils/board-return-url";
import { useCardCache } from "~/utils/cardCache";
import { formatToArray } from "~/utils/helpers";
import { isPublicId } from "~/utils/publicId";
import { DeleteLabelConfirmation } from "../../components/DeleteLabelConfirmation";
import CardDetail from "./CardDetail";
import { DeleteCardConfirmation } from "./components/DeleteCardConfirmation";

/** A card on a page of its own. Beside a board, CardPanel shows it. */
export default function CardPage({ isTemplate }: { isTemplate?: boolean }) {
  const router = useRouter();
  const cardCache = useCardCache();
  const { modalContentType, entityId, isOpen } = useModal();
  const { workspace, selectWorkspaceById } = useWorkspace();

  const [cardInUrl] = formatToArray(router.query.cardId);
  const cardId = isPublicId(cardInUrl) ? cardInUrl : undefined;

  const {
    data: card,
    isLoading,
    error,
  } = useGetCard(cardId ?? "", {
    query: {
      enabled: !!cardId,
      select: (res) => res.data,
    },
  });

  useEffect(() => {
    if (router.isReady && cardInUrl && !isLoading) {
      if (getApiErrorStatus(error) === 404 || !card) {
        void router.replace("/404");
      }
    }
  }, [router, cardInUrl, isLoading, error, card]);

  const cardWorkspacePublicId = card?.list.board.workspace.publicId;
  useEffect(() => {
    if (cardWorkspacePublicId) selectWorkspaceById(cardWorkspacePublicId);
  }, [cardWorkspacePublicId, selectWorkspaceById]);

  const board = card?.list.board;
  const boardId = board?.publicId;
  useBoardEvents(boardId);

  const boardsUrl = isTemplate ? "/templates" : "/boards";
  const { returnUrl } = router.query;
  const ownUrl = boardId ? `${boardsUrl}/${boardId}` : boardsUrl;
  const boardUrl = getBoardReturnUrl(returnUrl, ownUrl);
  // Opened from a For you area it goes back there, unless the link came from
  // someone whose area this isn't.
  const { people } = useAreas();
  const closeUrl = getBoardReturnUrl(
    returnUrl,
    ownUrl,
    people.map(({ boardPublicId }) => `/boards/${boardPublicId}`),
  );

  if (!cardId) return <></>;

  const refetchCard = async () => {
    await cardCache.byId.refetch({ cardPublicId: cardId });
  };

  return (
    <>
      <PageHead
        title={t`${card?.title ?? t`Card`} | ${board?.name ?? t`Board`}`}
      />
      <CardDetail
        key={cardId}
        cardPublicId={cardId}
        variant="page"
        isTemplate={isTemplate}
        breadcrumbs={[
          { label: workspace.name, href: boardsUrl },
          { label: board?.name ?? "", href: boardUrl },
        ]}
        resizeHref={boardUrlWithCard(closeUrl, cardId)}
        onClose={() => void router.push(closeUrl)}
      />

      <Modal
        modalSize="md"
        isVisible={isOpen && modalContentType === "NEW_FEEDBACK"}
      >
        <FeedbackModal />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "NEW_LABEL"}
      >
        <LabelForm boardPublicId={boardId ?? ""} refetch={refetchCard} />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "EDIT_LABEL"}
      >
        <LabelForm boardPublicId={boardId ?? ""} refetch={refetchCard} isEdit />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "DELETE_LABEL"}
      >
        <DeleteLabelConfirmation
          refetch={refetchCard}
          labelPublicId={entityId}
        />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "DELETE_CARD"}
      >
        <DeleteCardConfirmation
          boardPublicId={boardId ?? ""}
          cardPublicId={cardId}
          returnUrl={closeUrl}
        />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
      >
        <NewWorkspaceForm />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "EDIT_YOUTUBE"}
      >
        <EditYouTubeModal />
      </Modal>
    </>
  );
}
