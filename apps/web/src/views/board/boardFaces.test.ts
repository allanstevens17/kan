import { describe, expect, it } from "vitest";

import { getBoardFaces } from "./boardFaces";

const person = (
  publicId: string,
  status: "active" | "paused" | "invited" = "active",
) => ({ publicId, status, user: { id: `user-${publicId}`, name: publicId } });
const agent = (
  publicId: string,
  isAssigned = false,
  status: "active" | "paused" | "gone" = "active",
) => ({ publicId, isAssigned, status });

const faces = (given: Partial<Parameters<typeof getBoardFaces>[0]>) => {
  const { people, agents } = getBoardFaces({
    members: [],
    agents: [],
    userId: undefined,
    assignedMemberPublicIds: [],
    pickedMembers: [],
    pickedAgents: [],
    locale: "en",
    ...given,
  });
  return [
    people.map(({ publicId }) => publicId),
    agents.map(({ publicId }) => publicId),
  ];
};

describe("getBoardFaces", () => {
  it("puts you first, then those with cards, then the rest by name", () => {
    expect(
      faces({
        members: ["dan", "ann", "me", "cat"].map((id) => person(id)),
        userId: "user-me",
        assignedMemberPublicIds: ["dan"],
        agents: [agent("idle"), agent("busy", true)],
      }),
    ).toEqual([
      ["me", "dan", "ann", "cat"],
      ["busy", "idle"],
    ]);
  });

  it("leaves out the paused and gone unless they have cards or are picked", () => {
    expect(
      faces({
        members: [person("a", "paused"), person("b", "paused")],
        assignedMemberPublicIds: ["b"],
        agents: [
          agent("p", false, "paused"),
          agent("q", true, "gone"),
          agent("r", false, "paused"),
        ],
        pickedAgents: ["r"],
      }),
    ).toEqual([["b"], ["q", "r"]]);
  });

  it("leaves out people without an account", () => {
    expect(
      faces({ members: [{ ...person("a", "invited"), user: null }] }),
    ).toEqual([[], []]);
  });

  it("shows only the first few, and whoever is picked", () => {
    const [people] = faces({
      members: ["a", "b", "c", "d", "e", "f", "g"].map((id) => person(id)),
      pickedMembers: ["g"],
    });
    expect(people).toEqual(["a", "b", "c", "d", "g"]);
  });
});
