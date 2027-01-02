import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { ForbiddenException, Injectable } from "@nestjs/common";

import { currentAgent } from "@kan/db/agent-context";

/**
 * Fork addition. For what only a person may do, signed in as themselves. Their
 * own API key isn't enough: a script or an agent could be using it. Goes after
 * AuthGuard.
 */
@Injectable()
export class InPersonGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ isByKey?: boolean }>();
    if (request.isByKey !== false || currentAgent())
      throw new ForbiddenException(
        "Only a person can do this, signed in to Kan as themselves.",
      );
    return true;
  }
}
