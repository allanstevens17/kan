import type { ExecutionContext } from "@nestjs/common";
import { createParamDecorator } from "@nestjs/common";

import type { AuthenticatedRequest } from "../interfaces/request.interface.js";
import { assertAgentContext } from "../agent-context.js";

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    assertAgentContext(request);
    return request.user;
  },
);
