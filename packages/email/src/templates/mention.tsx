import { EmailLayout } from "./layout";

export const MentionTemplate = ({
  commenterName,
  boardName,
  cardTitle,
  cardUrl,
  buttonLabel = "View card",
}: {
  commenterName: string;
  boardName: string;
  cardTitle: string;
  cardUrl: string;
  buttonLabel?: string;
}) => (
  <EmailLayout
    preview={`${commenterName} mentioned you in a comment on ${cardTitle}`}
    title={`${commenterName} mentioned you`}
    buttonLabel={buttonLabel}
    buttonHref={cardUrl}
  >
    In a comment on <strong>{cardTitle}</strong> in the board{" "}
    <strong>{boardName}</strong>.
  </EmailLayout>
);

export default MentionTemplate;
