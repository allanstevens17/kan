import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { TbRobot } from "react-icons/tb";

import type { Question } from "./questionText";
import Avatar from "~/components/Avatar";
import { agentToolName } from "~/utils/agents";
import { getAvatarUrl } from "~/utils/helpers";
import { askerOf, peopleText } from "./questionText";

const SHOWN = 4;

/** Lets a translation put the faces where its sentence needs them. */
const Slot = ({ node }: { node: ReactNode }) => node;

/** Fork addition: who asks whom, as faces. Their names are in the tooltips. */
export default function QuestionPeople({
  question,
  children,
}: {
  question: Question;
  children: ReactNode;
}) {
  const { askedBy, isMine, people } = question;
  const agent = askedBy?.agent;
  const asker = askerOf(question);
  const peopleNames = new Intl.ListFormat(undefined, {
    type: "disjunction",
  }).format(peopleText(question));
  const image = agent ? agent.image : askedBy?.image;
  const more = people.slice(SHOWN);

  const from = (
    <span className="flex min-w-0 items-center gap-2 text-neutral-900 dark:text-dark-1000">
      <span className="flex shrink-0" title={asker}>
        <Avatar
          size="sm"
          name={asker}
          email=""
          imageUrl={image ? getAvatarUrl(image) : undefined}
          icon={agent ? <TbRobot size={16} /> : undefined}
        />
      </span>
      <span className="truncate font-medium">
        {/* Someone else's agent says whose it is. */}
        {agent && isMine ? (agent.name ?? agentToolName(agent.tool)) : asker}
      </span>
    </span>
  );
  const to = (
    <span className="flex shrink-0 items-center gap-1">
      {people.slice(0, SHOWN).map(({ name, image, isYou }, place) => (
        <span
          key={place}
          className="flex"
          title={isYou ? t`You` : (name ?? t`Someone`)}
        >
          <Avatar
            size="sm"
            name={name ?? t`Someone`}
            email=""
            imageUrl={image ? getAvatarUrl(image) : undefined}
          />
        </span>
      ))}
      {more.length > 0 && (
        <span title={more.map(({ name }) => name ?? t`Someone`).join(", ")}>
          +{more.length}
        </span>
      )}
    </span>
  );

  return (
    <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
      <p className="sr-only">{t`${asker} asks ${peopleNames}`}</p>
      <div
        aria-hidden="true"
        className="flex min-w-0 flex-1 items-center gap-2 text-[0.8125rem] whitespace-nowrap text-light-900 sm:flex-initial dark:text-dark-900"
      >
        <Trans>
          <Slot node={from} /> asks <Slot node={to} />
        </Trans>
      </div>
      {children}
    </div>
  );
}
