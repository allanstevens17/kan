import type * as pageUpkeepRepo from "@kan/db/repository/pageUpkeep.repo";
import { agentActingAs } from "@kan/db/agent-context";
import { nextDue } from "@kan/shared/upkeep";

type Stored = NonNullable<
  Awaited<ReturnType<typeof pageUpkeepRepo.getByTabId>>
>;

export const toUpkeep = (upkeep: Stored, userId: string) => ({
  every: upkeep.every,
  day: upkeep.day,
  time: upkeep.time,
  timeZone: upkeep.timeZone,
  until: upkeep.until,
  job: upkeep.job,
  agent: upkeep.agent.deletedAt ? null : { name: upkeep.agent.name },
  worksFor: upkeep.author?.name ?? null,
  doneAt: upkeep.doneAt.toISOString(),
  dueAt: nextDue(upkeep, upkeep.doneAt)?.toISOString() ?? null,
  isYours: agentActingAs(userId)?.agentId === upkeep.agentId,
});
