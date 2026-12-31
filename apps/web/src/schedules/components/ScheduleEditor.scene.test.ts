import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { book, pane, scheduleActivity } from "#testing/fixtures";
import { openedFields } from "../form.ts";
import { UpdateSchedule } from "../services/UpdateSchedule.ts";
import { ScheduleEditor } from "./ScheduleEditor.ts";

const rent = scheduleActivity("Rent", {
  amount: { op: "is", value: -120_000 },
  date: { start: "2026-01-05", frequency: "yearly", interval: 1 },
});

const opened = openedFields({
  schedule: rent,
  draft: {},
  today: "2026-01-01",
  format: (amount) => money(book, amount),
});

const editor = HtmlScene.make(ScheduleEditor, { schedule: "Rent", opened }).pipe(
  Effect.map((scene) =>
    scene
      .shared(OpenBook, book)
      .loaded("accounts", [])
      .loaded("categories", [])
      .loaded("preview", { description: "Every year on Jan 5th", dates: ["2026-01-05"] })
      .shared(Pane, pane),
  ),
);

const field = (name: string) => HtmlLocator.role("textbox", { name });

const save = HtmlLocator.role("button", { name: "Save" });

describe("ScheduleEditor", () => {
  it.effect("shows its next dates and what it costs a month", () =>
    Effect.gen(function* previews() {
      const scene = yield* editor;

      scene
        .expect(Locator.text("Every year on Jan 5th"))
        .toExist()
        .expect(Locator.text("Mon, Jan 5"))
        .toExist()
        .expect(Locator.text("100.00 a month"))
        .toExist()
        .expect(field("Amount"))
        .toHaveValue("1,200.00");
    }),
  );

  it.effect(
    "saves in minor units with the sign of its direction, and hands failures to the pane",
    () =>
      Effect.gen(function* saves() {
        const scene = yield* editor;

        scene
          .type(field("Amount"), "1,300.50")
          .click(save)
          .sent(Pane, PaneMessage.StartedSave())
          .expectExact(
            UpdateSchedule.make({
              params: { book: "b1", id: "Rent" },
              payload: {
                name: "Rent",
                payee: "Landlord",
                account: "a",
                amount: -130_050,
                amountOp: "is",
                date: "2026-01-05",
                dateOp: "isapprox",
                frequency: "yearly",
                interval: 1,
                patterns: [],
                skipWeekend: false,
                endMode: "never",
                postsTransaction: false,
                category: "c",
                notes: null,
              },
            }),
          )
          .fail(
            UpdateSchedule,
            new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }),
          )
          .sent(Pane, PaneMessage.FailedSave({ message: "Can't reach reeve" }));
      }),
  );

  it.effect("the guard's save says why it cannot save", () =>
    Effect.gen(function* refuses() {
      const scene = yield* editor;

      scene
        .type(field("Amount"), "x")
        .expect(save)
        .toBeDisabled()
        .shared(Pane, { ...pane, saveAsked: true })
        .sent(Pane, PaneMessage.FailedSave({ message: "The amount is not a number." }));
    }),
  );
});
