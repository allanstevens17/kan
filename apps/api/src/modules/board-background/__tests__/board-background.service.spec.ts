import { Readable } from "node:stream";
import { ForbiddenException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as backgroundImageRepo from "@kan/db/repository/boardBackgroundImage.repo";
import * as permissions from "@kan/server/utils/permissions";
import { starterPhotos } from "@kan/shared/constants";

import { BoardBackgroundService } from "../board-background.service.js";
import { clearSearchCache } from "../unsplash.js";

const board = {
  id: 2,
  workspaceId: 1,
  createdBy: "owner",
  type: "regular",
  visibility: "private",
  deletedAt: null,
};
const ids = { boardPublicId: "board_123456", userId: "user_1" };

let service: BoardBackgroundService;
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  clearSearchCache();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("UNSPLASH_ACCESS_KEY", "");
  vi.spyOn(
    boardRepo,
    "getWorkspaceAndBoardIdByBoardPublicId",
  ).mockResolvedValue(board as never);
  vi.spyOn(permissions, "assertCanEdit").mockResolvedValue(undefined);
  vi.spyOn(permissions, "assertBoardAccess").mockResolvedValue(undefined);
  service = new BoardBackgroundService();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("images", () => {
  it("needs the right to edit the board", async () => {
    vi.spyOn(permissions, "assertCanEdit").mockRejectedValue(
      new ForbiddenException(),
    );
    const list = vi.spyOn(backgroundImageRepo, "getAllByWorkspaceId");
    await expect(service.images(ids)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(list).not.toHaveBeenCalled();
  });
});

describe("upload", () => {
  it("refuses files that aren't a photo format, SVG included", async () => {
    for (const contentType of ["image/svg+xml", "text/html"])
      await expect(
        service.upload({
          ...ids,
          body: Readable.from(["x"]),
          contentType,
          size: 1,
        }),
      ).rejects.toMatchObject({ status: 415 });
  });
});

describe("removeImage", () => {
  const image = {
    id: 9,
    publicId: "img123456789",
    s3Key: "k",
    createdBy: "user_1",
  };

  it("follows the board delete right and keeps the file", async () => {
    vi.spyOn(backgroundImageRepo, "getByPublicId").mockResolvedValue(image);
    const remove = vi
      .spyOn(backgroundImageRepo, "softDelete")
      .mockResolvedValue(undefined as never);
    const canDelete = vi
      .spyOn(permissions, "assertCanDelete")
      .mockResolvedValue(undefined);

    await service.removeImage({ ...ids, imagePublicId: image.publicId });
    expect(canDelete).toHaveBeenCalledWith(
      expect.anything(),
      "user_1",
      1,
      "board:delete",
      "user_1",
    );
    expect(remove).toHaveBeenCalledWith(expect.anything(), 9);

    remove.mockClear();
    canDelete.mockRejectedValue(new ForbiddenException());
    await expect(
      service.removeImage({ ...ids, imagePublicId: image.publicId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("photos", () => {
  const answer = (count: number) =>
    Response.json({
      total_pages: 3,
      results: Array.from({ length: count }, (_, i) => ({
        id: `p${i}`,
        urls: { raw: `https://images.unsplash.com/photo-${i}` },
        user: { name: "Ann", username: "ann" },
      })),
    });

  it("offers the starter set when there is no key", async () => {
    expect(await service.photos({ query: "sea", page: 1 })).toEqual({
      results: starterPhotos,
      hasMore: false,
      searchEnabled: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("searches with the key and remembers the answer", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "key");
    fetchMock.mockResolvedValue(answer(2));
    const first = await service.photos({ query: "sea", page: 1 });
    expect(first).toMatchObject({ hasMore: true, searchEnabled: true });
    expect(first.results).toHaveLength(2);
    await service.photos({ query: "SEA", page: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      headers: { Authorization: "Client-ID key" },
    });
  });

  it("says when the hourly allowance is used up", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "key");
    fetchMock.mockResolvedValue(
      new Response("Rate Limit Exceeded", {
        status: 403,
        headers: { "x-ratelimit-remaining": "0" },
      }),
    );
    await expect(
      service.photos({ query: "sea", page: 1 }),
    ).rejects.toMatchObject({ status: 429 });
  });
});
