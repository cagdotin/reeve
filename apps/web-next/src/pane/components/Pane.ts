import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const ExitSchema = UiSchema.TaggedEnum({
  Opening: { request: Schema.Unknown, inDialog: Schema.Boolean },
  Closing: {},
  Leaving: { attempt: Router.Attempt },
});

type Exit = typeof ExitSchema.Type;

export const PaneMessage = UiSchema.TaggedEnum({
  RequestedOpen: { request: Schema.Unknown, inDialog: Schema.Boolean },
  RequestedClose: {},
  AttemptedNavigation: { attempt: Router.Attempt },
  KeptEditing: {},
  DiscardedChanges: {},
  AskedToSave: {},
  CancelledEditor: {},
  StartedSave: {},
  SucceededSave: {},
  FailedSave: { message: Schema.String },
  ChangedReports: { dirty: Schema.Boolean },
  LeftPage: {},
});

const PaneModelSchema = Schema.Struct({
  request: Schema.Unknown,
  inDialog: Schema.Boolean,
  opened: Schema.Finite,
  dirty: Schema.Boolean,
  saving: Schema.Boolean,
  saveAsked: Schema.Boolean,
  asking: Schema.NullOr(ExitSchema),
  error: Schema.NullOr(Schema.String),
});

type PaneModel = typeof PaneModelSchema.Type;

const settled = { dirty: false, saving: false, saveAsked: false, asking: null, error: null };

const isOpen = ({ request }: Pick<PaneModel, "request">) => request !== null;

const isGuarded = (model: PaneModel) => isOpen(model) && (model.dirty || model.saving);

const PaneDefinition = Html.component({
  name: "Pane",
  model: PaneModelSchema,
  message: PaneMessage,
  shares: {
    value: ({ model }) => ({
      request: model.request,
      opened: model.opened,
      open: isOpen(model) && !model.inDialog,
      saving: model.saving,
      saveAsked: model.saveAsked,
      asking: model.asking !== null,
      error: model.error,
    }),
    receives: [
      "RequestedOpen",
      "RequestedClose",
      "KeptEditing",
      "DiscardedChanges",
      "AskedToSave",
      "CancelledEditor",
      "StartedSave",
      "SucceededSave",
      "FailedSave",
      "LeftPage",
    ],
    collects: {
      schema: Schema.Struct({ dirty: Schema.Boolean }),
      onChange: (reports) =>
        PaneMessage.ChangedReports({ dirty: reports.some(({ dirty }) => dirty) }),
    },
  },
  restore: false,
});

const take = PaneDefinition.update(($, _message) => $.model);

type Step = Parameters<typeof take>[0];

const leaveBy = ($: Step, exit: Exit) =>
  ExitSchema.match(exit, {
    Opening: ({ inDialog, request }) =>
      $.evolve({ ...settled, request, inDialog, opened: (opened) => opened + 1 }),
    Closing: () => $.evolve({ ...settled, request: null }),
    Leaving: ({ attempt }) =>
      $.evolve({ ...settled, request: null }).run(
        Router.Retry.make({ attempt }).pipe(Command.asNoop),
      ),
  });

const askFirst = ($: Step, exit: Exit) => {
  if ($.model.saving) {
    return $.model;
  }

  return isGuarded($.model) ? $.evolve({ asking: exit }) : leaveBy($, exit);
};

export const Pane = PaneDefinition.make({
  init: () => ({ ...settled, request: null, inDialog: false, opened: 0 }),
  update: ($, message) =>
    PaneMessage.match(message, {
      RequestedOpen: ({ inDialog, request }) =>
        askFirst($, ExitSchema.Opening({ inDialog, request })),
      RequestedClose: () => (isOpen($.model) ? askFirst($, ExitSchema.Closing()) : $.model),
      AttemptedNavigation: ({ attempt }) => askFirst($, ExitSchema.Leaving({ attempt })),
      KeptEditing: () => ($.model.saving ? $.model : $.evolve({ asking: null })),
      DiscardedChanges: () =>
        $.model.asking === null || $.model.saving ? $.model : leaveBy($, $.model.asking),
      AskedToSave: () => ($.model.saving ? $.model : $.evolve({ saveAsked: true })),
      CancelledEditor: () => leaveBy($, ExitSchema.Closing()),
      StartedSave: () => $.evolve({ saving: true, saveAsked: false, error: null }),
      SucceededSave: () => leaveBy($, $.model.asking ?? ExitSchema.Closing()),
      FailedSave: ({ message: error }) =>
        $.evolve({ saving: false, saveAsked: false, asking: null, error }),
      ChangedReports: ({ dirty }) => $.evolve({ dirty }),
      LeftPage: () => (isOpen($.model) ? $.evolve({ ...settled, request: null }) : $.model),
    }),
  subscriptions: ({ model }) => [
    isGuarded(model)
      ? Router.blocked("pane", (attempt) => PaneMessage.AttemptedNavigation({ attempt }))
      : null,
  ],
});

export const definePane = <A>(schema: Schema.Codec<A, unknown>) => {
  const isRequest = Schema.is(schema);

  return {
    open: (request: A) => PaneMessage.RequestedOpen({ request, inDialog: false }),
    openDialog: (request: A) => PaneMessage.RequestedOpen({ request, inDialog: true }),
    shown: ({ request }: { readonly request: unknown }): A | null =>
      isRequest(request) ? request : null,
  };
};
