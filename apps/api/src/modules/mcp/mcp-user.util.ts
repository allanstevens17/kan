import { UnauthorizedException } from "@nestjs/common";

import type { User } from "../../common/interfaces/user.interface.js";
import { assertAgentContext } from "../../common/agent-context.js";

export function requireMcpUser(rawRequest: { user?: unknown } | undefined) {
  if (!rawRequest?.user) {
    throw new UnauthorizedException(
      "MCP request is missing an authenticated user",
    );
  }

  assertAgentContext(rawRequest);
  return rawRequest.user as User;
}
