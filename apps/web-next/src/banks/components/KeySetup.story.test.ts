import { assert, describe, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import { Story } from "effect/ui/testing";
import { ReadKeyFile } from "../services/ReadKeyFile.ts";
import { SetBankCredentials } from "../services/SetBankCredentials.ts";
import { KeySetup, KeySetupMessage } from "./KeySetup.ts";

const file = new File(["secret"], "reeve.pem");

const PEM = Redacted.make("secret");

describe("setting up the bank key", () => {
  it.effect("opens on the form without a key, and folds away once one is saved", () =>
    Effect.gen(function* saves() {
      const story = yield* Story.make(KeySetup, { applicationId: null, redirectUrl: null });

      assert.isTrue(story.model.editing);
      story
        .send(KeySetupMessage.UpdatedApplication({ applicationId: " app " }))
        .send(KeySetupMessage.Submitted())
        .expectNone()
        .send(KeySetupMessage.ChoseKeyFile({ files: [file] }))
        .resolve(ReadKeyFile, PEM)
        .send(KeySetupMessage.Submitted())
        .expectExact(
          SetBankCredentials.make({
            payload: {
              applicationId: "app",
              key: "secret",
              redirectUrl: "https://localhost/reeve",
            },
          }),
        )
        .resolve(SetBankCredentials, {
          applicationId: "app",
          redirectUrl: "https://localhost/reeve",
        });
      assert.isFalse(story.model.editing);
      assert.isNull(story.model.key);
    }),
  );

  it.effect("shows a saved key folded, and forgets a file that cannot be read", () =>
    Effect.gen(function* folds() {
      const story = yield* Story.make(KeySetup, { applicationId: "app", redirectUrl: null });

      assert.isFalse(story.model.editing);
      story
        .send(KeySetupMessage.ClickedReplace())
        .send(KeySetupMessage.ChoseKeyFile({ files: [file] }))
        .resolve(ReadKeyFile, null);
      assert.isNull(story.model.key);
    }),
  );
});
