import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { patchCachedBoards } from "./boardCache";

describe("changing a board in the cache", () => {
  it("changes every copy and leaves its archived cards alone", () => {
    const queryClient = new QueryClient();
    const archived = { pages: [{ data: { results: [] } }], pageParams: [] };
    queryClient.setQueryData(["/boards/b1", {}], {
      status: 200,
      data: { name: "Old", lists: [] },
    });
    queryClient.setQueryData(["/boards/b1", { labels: ["l1"] }], {
      status: 200,
      data: { name: "Old", lists: [] },
    });
    queryClient.setQueryData(["/boards/b1/archived-cards"], archived);

    patchCachedBoards(queryClient, (board) => ({ ...board, name: "New" }));

    for (const params of [{}, { labels: ["l1"] }])
      expect(queryClient.getQueryData(["/boards/b1", params])).toMatchObject({
        data: { name: "New" },
      });
    expect(queryClient.getQueryData(["/boards/b1/archived-cards"])).toBe(
      archived,
    );
  });
});
