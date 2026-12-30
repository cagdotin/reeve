import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { book, pane, payee, payeeActivity } from "#testing/fixtures";
import { MergePayees } from "../services/MergePayees.ts";
import { UpdatePayee } from "../services/UpdatePayee.ts";
import { PayeeEditor } from "./PayeeEditor.ts";

const everyone = [payee("Bila"), payee("Billa")];

const name = HtmlLocator.role("textbox", { name: "Name" });

const button = (label: string) => HtmlLocator.role("button", { name: label });

const editor = HtmlScene.make(PayeeEditor, { payee: payeeActivity("Bila"), everyone }).pipe(
  Effect.map((scene) => scene.shared(OpenBook, book).shared(Pane, pane)),
);

describe("PayeeEditor", () => {
  it.effect("saves what was typed, and tells the pane it is saving and saved", () =>
    Effect.gen(function* saves() {
      const scene = yield* editor;

      scene
        .type(HtmlLocator.role("textbox", { name: "Description" }), "The baker")
        .click(button("Save"))
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(
          UpdatePayee.make({
            params: { book: "b1", id: "Bila" },
            payload: {
              name: "Bila",
              description: "The baker",
              learnCategories: true,
              renameImports: false,
            },
          }),
        )
        .resolve(UpdatePayee, payee("Bila", { description: "The baker" }))
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );

  it.effect("a taken name turns Save into a merge, and a failure goes to the pane", () =>
    Effect.gen(function* merges() {
      const scene = yield* editor;

      scene
        .type(name, "billa")
        .expect(HtmlLocator.role("status"))
        .toExist()
        .click(button("Merge into Billa"))
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(MergePayees)
        .fail(MergePayees, new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }))
        .sent(Pane, PaneMessage.FailedSave({ message: "Can't reach reeve" }));
    }),
  );

  it.effect("the guard's save never merges, and says so", () =>
    Effect.gen(function* refuses() {
      const scene = yield* editor;

      scene.type(name, "Billa").shared(Pane, { ...pane, saveAsked: true });
      scene.sent(
        Pane,
        PaneMessage.FailedSave({
          message: "Merging into Billa takes its own button in the form.",
        }),
      );
    }),
  );
});
