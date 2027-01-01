import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { UpdateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { NewLineForm } from "./NewLineForm.ts";

const field = (name: string) => HtmlLocator.role("textbox", { name });

const add = HtmlLocator.role("button", { name: "Add" });

describe("NewLineForm", () => {
  it.effect("shows what a line comes to, and keeps it when adding fails", () =>
    Effect.gen(function* adds() {
      const form = yield* HtmlScene.make(NewLineForm, { receipt: "r1" });
      form
        .shared(OpenBook, book)
        .expect(add)
        .toBeDisabled()
        .type(field("New line text"), "Milk")
        .type(field("New line quantity"), "2")
        .type(field("New line unit price"), "1.65")
        .expect(HtmlLocator.placeholder("3.30"))
        .toExist()
        .click(add)
        .expectExact(
          UpdateReceipt.make({
            params: { book: "b1", id: "r1" },
            payload: { lines: [{ text: "Milk", quantity: 2, unitPrice: 165 }] },
          }),
        )
        .resolve(UpdateReceipt, Component.noop)
        .expect(field("New line text"))
        .toHaveValue("Milk");
    }),
  );
});
