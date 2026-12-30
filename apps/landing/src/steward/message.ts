import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DeskSchema } from "#steward/desk";

export const StewardMessage = UiSchema.TaggedEnum({
  OpenedChat: { id: Schema.String },
  StartedChat: { project: Schema.NullOr(Schema.String) },
  SelectedView: { view: Schema.Literals(["chats", "projects"]) },
  LeftProject: {},
  OpenedDrawer: {},
  ClosedDrawer: {},
  ToggledSidebar: { folded: Schema.Boolean },
  UpdatedQuery: { query: Schema.String },
  ClickedComposer: {},
  UpdatedDraft: { draft: Schema.String },
  PickedFiles: {
    files: Schema.Array(Schema.Struct({ name: Schema.String, bytes: Schema.Finite })),
  },
  RemovedFile: { id: Schema.String },
  Asked: { text: Schema.String },
  WroteOn: {},
  ClickedStop: {},
  ClickedRetry: { id: Schema.String },
  StartedProject: {},
  UpdatedProjectName: { name: Schema.String },
  NamedProject: {},
  CancelledProject: {},
  ChangedStill: { still: Schema.Boolean },
});

export const StewardDefinition = Html.component({
  name: "Steward",
  model: Schema.Struct({
    desk: DeskSchema,
    query: Schema.String,
    drawer: Schema.Boolean,
    folded: Schema.Boolean,
    naming: Schema.NullOr(Schema.String),
    still: Schema.Boolean,
  }),
  message: StewardMessage,
});

export const ComposerInput = Html.ref("ComposerInput", "textarea");

export const DrawerClose = Html.ref("DrawerClose", "button");

export const ProjectName = Html.ref("ProjectName", "input");
