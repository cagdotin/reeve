import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { FetchFromBank } from "../services/FetchFromBank.ts";
import { BankSync, BankSyncMessage } from "./BankSync.ts";

const everything = BankSyncMessage.RequestedSync({ book: "b1", accounts: ["a", "b"] });

describe("syncing from the bar", () => {
  it.effect("runs one sync at a time, and never past the bank's limit", () =>
    Effect.gen(function* syncs() {
      const story = yield* Story.make(BankSync, {});
      story
        .send(everything)
        .expectExact(FetchFromBank.make({ book: "b1", accounts: ["a", "b"], force: false }))
        .keepPending(FetchFromBank)
        .send(everything);
      assert.isTrue(story.model.syncing);
      story.resolve(FetchFromBank, Component.noop);
      assert.isFalse(story.model.syncing);
    }),
  );
});
