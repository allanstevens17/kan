/// <reference types="vite/client" />
import type { Type } from "@nestjs/common";
import { MCP_TOOL_METADATA_KEY } from "@rekog/mcp-nest";
import { describe, expect, it } from "vitest";

import { McpHttpController } from "../../modules/mcp/mcp.controller.js";
import {
  FOR_AGENTS,
  isForAgents,
  isToolForAgents,
  NOT_FOR_AGENTS,
  TOOLS_FOR_AGENTS,
  TOOLS_NOT_FOR_AGENTS,
} from "../agent-allow-list.js";

const classes = (files: Record<string, Record<string, unknown>>) =>
  Object.values(files)
    .flatMap((exports) => Object.values(exports))
    .filter((value): value is Type => typeof value === "function");

const methods = (cls: Type) =>
  Object.values(
    Object.getOwnPropertyDescriptors((cls.prototype ?? {}) as object),
  )
    .map(({ value }: { value?: unknown }) => value)
    .filter((value): value is object => typeof value === "function");

const routes = classes(
  import.meta.glob<Record<string, unknown>>(
    "../../modules/**/*.controller.ts",
    {
      eager: true,
    },
  ),
).flatMap((cls) =>
  methods(cls)
    .filter((method) => Reflect.hasMetadata("path", method))
    .map((method) => ({
      cls,
      method,
      id: (
        Reflect.getMetadata("swagger/apiOperation", method) as
          { operationId?: string } | undefined
      )?.operationId,
    })),
);

const tools = classes(
  import.meta.glob<Record<string, unknown>>(
    "../../modules/mcp/tools/*.tools.ts",
    { eager: true },
  ),
).flatMap((cls) =>
  methods(cls).flatMap((method) => {
    const tool = Reflect.getMetadata(MCP_TOOL_METADATA_KEY, method) as
      { name: string } | undefined;
    return tool ? [tool.name] : [];
  }),
);

const unsorted = (
  names: string[],
  allowed: ReadonlySet<string>,
  refused: ReadonlySet<string>,
) => names.filter((name) => allowed.has(name) === refused.has(name));

describe("what agents may use", () => {
  it("has every route on exactly one of the two lists", () => {
    const ids = routes.flatMap(({ id }) => id ?? []);
    expect(ids.length).toBeGreaterThan(100);
    expect(unsorted(ids, FOR_AGENTS, NOT_FOR_AGENTS)).toEqual([]);
    expect([...FOR_AGENTS].filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("has every MCP tool on exactly one of the two lists", () => {
    expect(tools.length).toBeGreaterThan(80);
    expect(unsorted(tools, TOOLS_FOR_AGENTS, TOOLS_NOT_FOR_AGENTS)).toEqual([]);
    expect([...TOOLS_FOR_AGENTS].filter((t) => !tools.includes(t))).toEqual([]);
  });

  it("closes routes that have no operation id, but not the MCP server", () => {
    const isMcp = ({ cls }: { cls: Type }) => cls === McpHttpController;
    expect(routes.filter(isMcp).length).toBeGreaterThan(0);
    const open = routes.filter(
      (route) => !isMcp(route) && isForAgents(route.cls, route.method),
    );
    expect(open.every(({ id }) => id && FOR_AGENTS.has(id))).toBe(true);
    expect(open).toHaveLength(FOR_AGENTS.size);
    expect(isToolForAgents("anything_new")).toBe(false);
  });
});
