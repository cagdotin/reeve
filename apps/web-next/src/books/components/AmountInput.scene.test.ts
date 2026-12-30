import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlCommand } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { book } from "#testing/fixtures";
import { AmountInput, AmountInputEvents } from "./AmountInput.ts";
import { OpenBook } from "./OpenBook.ts";

const field = HtmlLocator.role("textbox", { name: "Food" });

const input = (value: number) =>
  HtmlScene.make(AmountInput, { label: "Food", value, zeroAsBlank: true }).pipe(
    Effect.map((scene) =>
      scene.shared(OpenBook, book).focus(field).resolve(HtmlCommand.Select, { found: true }),
    ),
  );

describe("an amount in a cell", () => {
  it.effect("is saved when the field is left, sums worked out", () =>
    Effect.gen(function* saves() {
      const scene = yield* input(0);

      scene
        .expect(field)
        .toHaveValue("")
        .type(field, "100+25.50")
        .blur(field)
        .emitted(AmountInputEvents.Committed({ amount: 12_550 }));
    }),
  );

  it.effect("is dropped by Escape, when unreadable and when unchanged", () =>
    Effect.gen(function* drops() {
      const scene = yield* input(5000);

      scene
        .type(field, "70")
        .keydown(field, "Escape")
        .resolve(HtmlCommand.Blur, { found: true })
        .blur(field)
        .expect(field)
        .toHaveValue("50.00");
      scene.focus(field).resolve(HtmlCommand.Select, { found: true });
      scene.type(field, "lots").blur(field).expect(field).toHaveValue("50.00");
      scene.focus(field).resolve(HtmlCommand.Select, { found: true });
      scene.type(field, "50").blur(field).expect(field).toHaveValue("50.00");
    }),
  );
});
