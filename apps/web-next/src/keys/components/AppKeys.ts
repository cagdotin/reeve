import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { goTo } from "#navigation";
import { Overlays, OverlaysMessage } from "#shell/components/Overlays";
import { Trail } from "#shell/components/Trail";
import { Notify, notifyFailure } from "#toasts/services/Notify";
import { Redo } from "#undo/services/Redo";
import { Undo } from "#undo/services/Undo";
import { onKey, PLACE_KEYS } from "../keys.ts";
import { ShortcutsDialog } from "./ShortcutsDialog.ts";

const AppKeysMessage = UiSchema.TaggedEnum({
  PressedPlace: { to: Schema.String },
  PressedLauncher: {},
  PressedShortcuts: {},
  PressedSidebar: {},
  PressedUndo: {},
  PressedRedo: {},
  SucceededStep: { done: Schema.Boolean, name: Schema.String },
  FailedStep: FailureSchema.fields,
});

export const AppKeysEvents = UiSchema.TaggedEnum({ ToggledSidebar: {} });

const PLACES = PLACE_KEYS.map(({ key, to }) => ({
  key,
  message: AppKeysMessage.PressedPlace({ to }),
}));

const stepped = (name: string) => ({
  onSuccess: ({ done }: { readonly done: boolean }) => AppKeysMessage.SucceededStep({ done, name }),
  onFailure: (problem: { readonly message: string }) =>
    AppKeysMessage.FailedStep(describeFailure(problem)),
});

export const AppKeys = Html.component({
  name: "AppKeys",
  props: Schema.Struct({ folds: Schema.Boolean }),
  model: Schema.Null,
  message: AppKeysMessage,
  events: AppKeysEvents,
  reads: { book: OpenBook, trail: Trail },
}).make({
  init: () => null,
  subscriptions: ({ props }) => [
    HtmlSubscription.keySequences([
      ...PLACES,
      ...onKey("launcher", AppKeysMessage.PressedLauncher()),
      ...onKey("shortcuts", AppKeysMessage.PressedShortcuts()),
      ...onKey("undo", AppKeysMessage.PressedUndo()),
      ...onKey("redo", AppKeysMessage.PressedRedo()),
      ...(props.folds ? onKey("sidebar", AppKeysMessage.PressedSidebar()) : []),
    ]),
  ],
  update: ($, message) => {
    const params = { book: $.reads.book.id };

    return AppKeysMessage.match(message, {
      PressedPlace: ({ to }) => $.run(goTo($.reads.trail.places[to] ?? to)),
      PressedLauncher: () =>
        $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "launcher" })),
      PressedShortcuts: () =>
        $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "shortcuts" })),
      PressedSidebar: () => $.emit(AppKeysEvents.ToggledSidebar()),
      PressedUndo: () => $.run(Undo.make({ params }).pipe(Command.match(stepped("undo")))),
      PressedRedo: () => $.run(Redo.make({ params }).pipe(Command.match(stepped("redo")))),
      SucceededStep: ({ done, name }) =>
        done ? $.model : $.run(Notify.make({ title: `Nothing to ${name}` })),
      FailedStep: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h) => ShortcutsDialog(h, {}),
});
