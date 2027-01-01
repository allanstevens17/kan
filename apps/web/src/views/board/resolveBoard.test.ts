import { describe, expect, it } from "vitest";

import type { BoardDetail } from "../../utils/boardCache";
import type { ResolvedBoard } from "./resolveBoard";
import { isHidingDone } from "./hideDone";
import { resolveBoard, withoutDone } from "./resolveBoard";

const member = (publicId: string) => ({ publicId, email: `${publicId}@x` });

describe("resolveBoard", () => {
  it("puts labels and members back on cards, in the card's order", () => {
    const board = {
      labels: [
        { publicId: "l1", name: "Bug" },
        { publicId: "l2", name: "Idea" },
      ],
      workspace: { members: [member("m1")] },
      // m2 lost board access but is still on a card.
      members: [member("m1"), member("m2")],
      agents: [{ publicId: "a1", name: "Bo" }],
      lists: [
        {
          publicId: "a",
          cards: [
            {
              publicId: "c1",
              labelPublicIds: ["l2", "l1", "gone"],
              memberPublicIds: ["m2", "m1"],
              agentPublicIds: ["a1"],
            },
          ],
        },
      ],
    } as unknown as BoardDetail;

    const [card] = resolveBoard(board).lists[0]!.cards;
    expect(card!.labels.map((l) => l.name)).toEqual(["Idea", "Bug"]);
    expect(card!.members.map((m) => m.publicId)).toEqual(["m2", "m1"]);
    expect(card!.agents.map((a) => a.name)).toEqual(["Bo"]);
  });

  it("has no done cards in a list that doesn't show what is done", () => {
    const completedAt = "2026-01-01T00:00:00.000Z";
    const cards = [
      {
        publicId: "c1",
        completedAt,
        labelPublicIds: [],
        memberPublicIds: [],
        agentPublicIds: [],
      },
    ];
    const board = resolveBoard({
      labels: [],
      workspace: { members: [] },
      members: [],
      agents: [],
      lists: [
        { publicId: "tasks", showDone: true, cards },
        { publicId: "notes", showDone: false, cards },
      ],
    } as unknown as BoardDetail);

    expect(board.lists.map(({ cards }) => cards[0]!.completedAt)).toEqual([
      completedAt,
      null,
    ]);
    // So hiding what is done leaves that list alone.
    expect(withoutDone(board).lists.map(({ cards }) => cards.length)).toEqual([
      0, 1,
    ]);
  });
});

describe("withoutDone", () => {
  it("leaves out the cards marked done, and keeps every list", () => {
    const board = {
      lists: [
        {
          publicId: "a",
          cards: [
            { publicId: "c1", completedAt: null },
            { publicId: "c2", completedAt: "2026-01-01T00:00:00.000Z" },
          ],
        },
        {
          publicId: "b",
          cards: [{ publicId: "c3", completedAt: "2026-01-01T00:00:00.000Z" }],
        },
      ],
    } as unknown as ResolvedBoard;

    expect(
      withoutDone(board).lists.map(({ cards }) =>
        cards.map(({ publicId }) => publicId),
      ),
    ).toEqual([["c1"], []]);
  });

  it("is only asked for by ?done=hide", () => {
    expect(isHidingDone({ done: "hide" })).toBe(true);
    expect(isHidingDone({})).toBe(false);
    expect(isHidingDone({ done: [] })).toBe(false);
  });
});
