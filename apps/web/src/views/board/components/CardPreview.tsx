import type { BoardCard } from "../types";
import Card from "./Card";

interface CardPreviewProps {
  card: BoardCard;
  cardPrefix: string;
  // Fork addition: set by the card's list. Off hides the ID line.
  showCardId?: boolean;
}

export default function CardPreview({
  card,
  cardPrefix,
  showCardId = false,
}: CardPreviewProps) {
  return (
    <Card
      title={card.title}
      ticketNumber={
        showCardId && card.cardNumber != null
          ? `${cardPrefix}-${card.cardNumber}`
          : null
      }
      labels={card.labels}
      members={card.members}
      agents={card.agents}
      summary={card.summary}
      checklists={card.checklists}
      description={card.description ?? null}
      comments={card.comments}
      attachments={card.attachments}
      dueDate={card.dueDate ?? null}
    />
  );
}
