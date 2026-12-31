import type { RawBodyRequest } from "@nestjs/common";
import type { Request, Response } from "express";
import { All, Controller, ForbiddenException, Req, Res } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";

import { AGENT_KEY_PREFIX } from "../../common/agent-context.js";
import { auth, headersFromRaw } from "../../common/session.util.js";

// Nest has already parsed the body, so better-auth gets a fetch Request built
// from the raw bytes instead of its Node handler.
@ApiExcludeController()
@Controller("api/auth")
export class AuthController {
  @All("*path")
  async handle(@Req() req: RawBodyRequest<Request>, @Res() res: Response) {
    // Fork addition. Everything here is the owner's account: their password,
    // their sessions, making keys. None of it is for their agents.
    if (
      [req.headers.authorization, req.headers["x-api-key"]].some((value) =>
        String(value).includes(AGENT_KEY_PREFIX),
      )
    )
      throw new ForbiddenException("Agents can't use this.");

    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const response = await auth.handler(
      new Request(new URL(req.originalUrl, `http://${req.headers.host}`), {
        method: req.method,
        headers: headersFromRaw(req.headers),
        body: hasBody ? req.rawBody : undefined,
      }),
    );

    res.status(response.status);
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie") res.setHeader(name, value);
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) res.setHeader("set-cookie", cookies);
    res.send(Buffer.from(await response.arrayBuffer()));
  }
}
