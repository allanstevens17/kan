import { AsyncLocalStorage } from "node:async_hooks";
import type { ExecutionContext, NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";

import type { CurrentAgent } from "@kan/db/agent-context";
import { currentAgent, setAgentReader } from "@kan/db/agent-context";

import { isForAgents, isToolForAgents } from "./agent-allow-list.js";

/**
 * Fork addition. Agent keys carry this in front, so one can always be told from
 * a person's own key, even when nothing is known about it any more.
 */
export const AGENT_KEY_PREFIX = "kan_agent_";

// Filled in by the guard. The middleware opens it earlier, because a guard
// can't hand a new async context to the handler that runs after it.
const requests = new AsyncLocalStorage<{ agent?: CurrentAgent }>();
setAgentReader(() => requests.getStore()?.agent);

@Injectable()
export class AgentContextMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction) {
    requests.run({}, next);
  }
}

interface AgentRequest {
  agent?: CurrentAgent;
  body?: unknown;
}

const toolCalls = (body: unknown) =>
  (Array.isArray(body) ? body : [body]).flatMap((message) => {
    const { method, params } = (message ?? {}) as {
      method?: unknown;
      params?: { name?: unknown };
    };
    return method === "tools/call" ? [String(params?.name)] : [];
  });

/** Lets an agent in, but only to what is on the list for agents. */
export function admitAgent(
  context: ExecutionContext,
  agent: CurrentAgent | undefined,
) {
  if (!agent) return;
  const store = requests.getStore();
  const request = context.switchToHttp().getRequest<AgentRequest>();

  if (
    !isForAgents(context.getClass(), context.getHandler()) ||
    !toolCalls(request.body).every(isToolForAgents)
  )
    throw new ForbiddenException(
      "Agents can't do this. The person you work for can, in Kan.",
    );

  if (!store) throw new InternalServerErrorException();
  store.agent = agent;
  request.agent = agent;
}

/**
 * Every check on an agent reads the async context. If that were ever lost on
 * the way, the agent would pass for its owner, so nothing runs without it.
 */
export function assertAgentContext(request: object) {
  if ((request as AgentRequest).agent !== currentAgent())
    throw new InternalServerErrorException();
}
