import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

it.effect.each<[string, { from: string; to: string }]>([
  ["from", { from: "gone", to: "to-budget" }],
  ["to", { from: "to-budget", to: "gone" }],
])("says a missing %s category is not found, rather than failing in storage", ([_side, move]) =>
  Effect.gen(function* saysAMissingCategoryIsNot() {
    const failure = yield* s.fails("move_budget", { month: "2026-06", amount: 100, ...move });
    expect(failure._tag).toBe("NotFound");
  }),
);
