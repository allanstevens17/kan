import type { Response } from "express";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import {
  ApiExcludeEndpoint,
  ApiExtension,
  ApiOperation,
  ApiParam,
} from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import {
  AddGitHubFileDto,
  AddGitHubPageDto,
  CardGitHubFilesDto,
  ConnectGitHubDto,
  GitHubAccountsDto,
  GitHubFileDto,
  GitHubFilesDto,
  GitHubFilesQueryDto,
  GitHubLinkDto,
  GitHubReaderSignInDto,
  GitHubSignedInDto,
  GitHubSignInDto,
} from "./dto/github.dto.js";
import { GitHubService } from "./github.service.js";

@ApiExtension("x-internal", true)
@AuthenticatedController("GitHub", "workspaces/:workspacePublicId/github")
@ApiParam({ name: "workspacePublicId" })
export class GitHubConnectionController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Get()
  @ApiOperation({
    operationId: "getGitHubAccounts",
    summary: "List the GitHub accounts a workspace can show files from",
  })
  @ZodResponse({ status: 200, type: GitHubAccountsDto })
  async accounts(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ) {
    return this.gitHubService.getAccounts({
      workspacePublicId,
      userId: user.id,
    });
  }

  @Post()
  @ApiOperation({
    operationId: "connectGitHubAccount",
    summary: "Choose which repositories a workspace may show files from",
  })
  @ZodResponse({ status: 201, type: GitHubAccountsDto })
  async connect(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Body() input: ConnectGitHubDto,
  ) {
    return this.gitHubService.connect({
      ...input,
      workspacePublicId,
      userId: user.id,
    });
  }

  @Post("sign-in")
  @ApiOperation({
    operationId: "startGitHubSignIn",
    summary: "Get the address where someone shows which accounts are theirs",
  })
  @ZodResponse({ status: 201, type: GitHubLinkDto })
  async signIn(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Headers("origin") origin?: string,
  ) {
    return this.gitHubService.startSignIn({
      workspacePublicId,
      userId: user.id,
      origin,
    });
  }

  @Get("files")
  @ApiOperation({
    operationId: "getGitHubFiles",
    summary: "List the files of a repository that can be shown",
  })
  @ZodResponse({ status: 200, type: GitHubFilesDto })
  async files(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Query() query: GitHubFilesQueryDto,
  ) {
    return this.gitHubService.searchFiles({
      ...query,
      workspacePublicId,
      userId: user.id,
    });
  }

  @Delete(":connectionPublicId")
  @ApiOperation({
    operationId: "disconnectGitHubAccount",
    summary: "Stop showing files from a GitHub account",
  })
  @ApiParam({ name: "connectionPublicId" })
  @NoContent()
  async disconnect(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Param("connectionPublicId") connectionPublicId: string,
  ) {
    await this.gitHubService.disconnect({
      workspacePublicId,
      connectionPublicId,
      userId: user.id,
    });
  }
}

@ApiExtension("x-internal", true)
@AuthenticatedController("GitHub", "github/sign-in")
export class GitHubSignInController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Post()
  @ApiOperation({
    operationId: "finishGitHubSignIn",
    summary: "See which accounts can be connected, after signing in to GitHub",
  })
  @ZodResponse({ status: 201, type: GitHubSignedInDto })
  async finish(@CurrentUser() user: User, @Body() input: GitHubSignInDto) {
    return this.gitHubService.finishSignIn({ ...input, userId: user.id });
  }
}

@ApiExtension("x-internal", true)
@AuthenticatedController("GitHub", "github/account")
export class GitHubReaderController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Post("sign-in")
  @ApiOperation({
    operationId: "startGitHubReaderSignIn",
    summary: "Get the address where someone shows who they are on GitHub",
  })
  @ZodResponse({ status: 201, type: GitHubLinkDto })
  signIn(
    @CurrentUser() user: User,
    @Body() input: GitHubReaderSignInDto,
    @Headers("origin") origin?: string,
  ) {
    return this.gitHubService.startReaderSignIn({
      ...input,
      userId: user.id,
      origin,
    });
  }

  /** The browser comes here from GitHub, and goes back to where it was. */
  @Get()
  @ApiExcludeEndpoint()
  async finish(
    @CurrentUser() user: User,
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const { code, state } = query;
    res.redirect(
      302,
      await this.gitHubService.finishReaderSignIn({
        code: typeof code === "string" ? code : "",
        state: typeof state === "string" ? state : "",
        userId: user.id,
      }),
    );
  }
}

/** Without a session: GitHub may send the browser to another address of ours. */
@Controller("github/callback")
export class GitHubCallbackController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Get()
  @ApiExcludeEndpoint()
  callback(
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): void {
    const text = (name: string) => {
      const value = query[name];
      return typeof value === "string" ? value : undefined;
    };
    res.redirect(
      302,
      this.gitHubService.afterGitHub({
        code: text("code"),
        state: text("state"),
        error: text("error"),
      }),
    );
  }
}

@AuthenticatedController("GitHub", "boards/:boardPublicId/github-files")
@ApiParam({ name: "boardPublicId" })
export class BoardGitHubFileController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Post()
  @ApiOperation({
    operationId: "addGitHubFileToBoard",
    summary: "Show a file on GitHub as a tab of a board",
  })
  @ZodResponse({ status: 201, type: GitHubFileDto })
  async add(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: AddGitHubPageDto,
  ) {
    return this.gitHubService.addToBoard({
      ...input,
      boardPublicId,
      userId: user.id,
    });
  }
}

@AuthenticatedController("GitHub", "cards/:cardPublicId/github-files")
@ApiParam({ name: "cardPublicId" })
export class CardGitHubFileController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Get()
  @ApiOperation({
    operationId: "getCardGitHubFiles",
    summary: "List the files on GitHub shown on a card",
  })
  @ZodResponse({ status: 200, type: CardGitHubFilesDto })
  async list(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.gitHubService.getCardFiles({ cardPublicId, userId: user.id });
  }

  @Post()
  @ApiOperation({
    operationId: "addGitHubFileToCard",
    summary: "Show a file on GitHub on a card",
  })
  @ZodResponse({ status: 201, type: GitHubFileDto })
  async add(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: AddGitHubFileDto,
  ) {
    return this.gitHubService.addToCard({
      ...input,
      cardPublicId,
      userId: user.id,
    });
  }

  @Delete(":filePublicId")
  @ApiOperation({
    operationId: "removeGitHubFileFromCard",
    summary: "Stop showing a file on a card. The file itself stays on GitHub",
  })
  @ApiParam({ name: "filePublicId" })
  @NoContent()
  async remove(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("filePublicId") filePublicId: string,
  ) {
    await this.gitHubService.removeFromCard({
      cardPublicId,
      filePublicId,
      userId: user.id,
    });
  }
}

@AuthenticatedController("GitHub", "github-files/:filePublicId")
@ApiParam({ name: "filePublicId" })
export class GitHubFileController {
  constructor(private readonly gitHubService: GitHubService) {}

  @Get()
  @ApiOperation({
    operationId: "getGitHubFile",
    summary: "Read a file on GitHub that is shown on a board or card",
  })
  @ZodResponse({ status: 200, type: GitHubFileDto })
  async file(
    @CurrentUser() user: User,
    @Param("filePublicId") filePublicId: string,
  ) {
    return this.gitHubService.getFile({ filePublicId, userId: user.id });
  }
}
