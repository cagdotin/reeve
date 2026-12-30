import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

it.effect("refuses a note on nothing", () =>
  Effect.gen(function* refusesANoteOnNothing() {
    expect((yield* s.fails("set_note", { id: "gone", note: "lost" }))._tag).toBe("NotFound");
  }),
);

it.effect("sets notes on an account, a category, a group and a budget month", () =>
  Effect.gen(function* setsNotesOnAnAccountA() {
    const account = yield* s.call("create_account", { name: "Checking" });
    const [group] = yield* s.call("list_categories");

    for (const id of [
      account.id,
      present(group).id,
      present(present(group).categories[0]).id,
      "budget-2026-06",
    ]) {
      expect((yield* s.call("set_note", { id, note: "kept" })).note).toBe("kept");
    }
  }),
);

it.effect("deletes a group's note with the group, and undo brings both back", () =>
  Effect.gen(function* deletesAGroupSNoteWith() {
    const group = yield* s.call("create_category_group", { name: "Temporary" });
    yield* s.call("set_note", { id: group.id, note: "kept" });
    yield* s.call("delete_category_group", { id: group.id });
    yield* s.fails("set_note", { id: group.id, note: "again" });
    yield* s.call("undo");
    expect((yield* s.call("set_note", { id: group.id, note: "again" })).note).toBe("again");
  }),
);
