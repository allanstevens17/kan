import type { Readable } from "node:stream";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";

import { agentActingAs } from "@kan/db/agent-context";
import * as userRepo from "@kan/db/repository/user.repo";
import { generateAvatarUrl } from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { db, setUserPassword } from "../../common/session.util.js";
import { storeAvatar } from "../../common/store-avatar.util.js";

@Injectable()
export class UserService {
  async getUser(input: { userId: string }) {
    const user = await assertFound(
      userRepo.getById(db, input.userId),
      `User not found`,
    );
    const apiKey = user.apiKeys[0];
    const agent = agentActingAs(user.id);

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      image: await generateAvatarUrl(user.image),
      hasPassword: user.hasPassword,
      hasMagicLinkAccount: user.hasMagicLinkAccount,
      apiKey: apiKey ? { prefix: apiKey.prefix } : null,
      agent: agent ? { name: agent.name, tool: agent.tool } : null,
    };
  }

  async update(input: { userId: string; name?: string; image?: string }) {
    await assertFound(
      userRepo.update(db, input.userId, {
        name: input.name,
        image: input.image,
      }),
      `User not found`,
    );

    return this.getUser(input);
  }

  async setPassword(input: {
    userId: string;
    newPassword: string;
    headers: Headers;
  }) {
    const user = await assertFound(
      userRepo.getById(db, input.userId),
      `User not found`,
    );

    if (user.hasPassword)
      throw new BadRequestException(
        `Password already set; use change password instead`,
      );

    try {
      await setUserPassword(input.headers, input.newPassword);
    } catch {
      throw new InternalServerErrorException("Failed to set password");
    }

    return { success: true };
  }

  async uploadAvatar(input: {
    userId: string;
    body: Readable;
    filename: string;
    contentType: string;
    maxBytes: number;
  }) {
    const key = await storeAvatar({ ...input, folder: input.userId });
    await userRepo.update(db, input.userId, { image: key });

    return { success: true };
  }
}
