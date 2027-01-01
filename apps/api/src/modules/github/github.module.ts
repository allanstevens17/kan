import { Module } from "@nestjs/common";

import {
  BoardGitHubFileController,
  CardGitHubFileController,
  GitHubCallbackController,
  GitHubConnectionController,
  GitHubFileController,
  GitHubReaderController,
  GitHubSignInController,
} from "./github.controller.js";
import { GitHubService } from "./github.service.js";

@Module({
  controllers: [
    BoardGitHubFileController,
    CardGitHubFileController,
    GitHubCallbackController,
    GitHubConnectionController,
    GitHubFileController,
    GitHubReaderController,
    GitHubSignInController,
  ],
  providers: [GitHubService],
  exports: [GitHubService],
})
export class GitHubModule {}
