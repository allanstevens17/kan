import type { IncomingHttpHeaders } from "http";
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from "@nestjs/common";

import type { CurrentAgent } from "@kan/db/agent-context";
import { initAuth } from "@kan/auth/server";
import { createDrizzleClient } from "@kan/db/client";
import * as agentRepo from "@kan/db/repository/agent.repo";
import { createLogger } from "@kan/logger";

import type { User } from "./interfaces/user.interface.js";
import { AGENT_KEY_PREFIX } from "./agent-context.js";

const log = createLogger("auth");

export const db = createDrizzleClient();
export const auth = initAuth(db);

export function headersFromRaw(raw: IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (!value) continue;
    for (const v of Array.isArray(value) ? value : [value])
      headers.append(key, v);
  }
  return headers;
}

const isRateLimitedApiKeyError = (
  error: unknown,
): error is { body: { details?: { tryAgainIn?: number } } } =>
  typeof error === "object" &&
  error !== null &&
  (error as { name?: unknown }).name === "APIError" &&
  (error as { body?: { code?: unknown } }).body?.code === "RATE_LIMITED";

// An invalid or revoked API key makes better-auth throw; treat that as signed
// out (401 from AuthGuard) rather than letting its 403 through. A key over
// its rate limit is a 429.
export async function resolveUserFromHeaders(
  headers: Headers,
): Promise<{ user: User | null; agent?: CurrentAgent; isByKey?: boolean }> {
  let session: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    session = await auth.api.getSession({ headers });
  } catch (error) {
    if (isRateLimitedApiKeyError(error)) {
      const tryAgainIn = error.body.details?.tryAgainIn;
      throw new HttpException(
        "Rate limit exceeded for this API key." +
          (tryAgainIn ? ` Try again in ${Math.ceil(tryAgainIn / 1000)}s.` : ""),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    log.warn(
      { err: error },
      "Failed to get session, treating as unauthenticated",
    );
    return { user: null };
  }
  if (!session) return { user: null };

  // Signed in with a key, the session's token is that key and its id the key's.
  const isByKey = headers.has("authorization") || headers.has("x-api-key");
  if (!session.session.token.startsWith(AGENT_KEY_PREFIX))
    return { user: session.user, isByKey };

  // Fork addition. Without this the key would do whatever its owner can, so a
  // key that no agent answers for is refused rather than let through.
  const found = await agentRepo.getByApiKeyId(db, Number(session.session.id));
  if (found?.agent.userId !== session.user.id)
    throw new UnauthorizedException("This agent is no longer connected.");
  if (found.paused)
    throw new ForbiddenException(
      "This agent is paused. The person you work for can resume it in Kan.",
    );
  return { user: session.user, agent: found.agent, isByKey: true };
}

/** Makes a key for an agent. It is only readable here, once. */
export async function createAgentKey(userId: string, name: string) {
  const { id, key } = await auth.api.createApiKey({
    body: { userId, name: name.slice(0, 32), prefix: AGENT_KEY_PREFIX },
  });
  return { id: Number(id), key };
}

export function sendMagicLinkInvite(
  headers: Headers,
  input: { email: string; callbackURL: string },
) {
  return auth.api.signInMagicLink({
    headers,
    body: { email: input.email, callbackURL: input.callbackURL },
  });
}

export function setUserPassword(headers: Headers, newPassword: string) {
  return auth.api.setPassword({ headers, body: { newPassword } });
}
