import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";

import type { AuthenticatedRequest } from "../interfaces/request.interface.js";
import { admitAgent } from "../agent-context.js";
import { headersFromRaw, resolveUserFromHeaders } from "../session.util.js";

@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const { user, agent, isByKey } = await resolveUserFromHeaders(
      headersFromRaw(request.headers),
    );
    if (!user) throw new UnauthorizedException();

    admitAgent(context, agent);

    request.user = user;
    request.isByKey = isByKey;
    return true;
  }
}
