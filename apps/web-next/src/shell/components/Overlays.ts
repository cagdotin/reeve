import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const OverlaySchema = Schema.Literals(["launcher", "shortcuts"]);

export const OverlaysMessage = UiSchema.TaggedEnum({
  RequestedOverlay: { overlay: OverlaySchema },
  ToggledOverlay: { overlay: OverlaySchema },
  ClosedOverlay: {},
});

export const Overlays = Html.component({
  name: "Overlays",
  model: Schema.Struct({ open: Schema.NullOr(OverlaySchema) }),
  message: OverlaysMessage,
  shares: {
    value: ({ model }) => model,
    receives: ["RequestedOverlay", "ToggledOverlay", "ClosedOverlay"],
  },
}).make({
  init: () => ({ open: null }),
  update: {
    RequestedOverlay: ($, { overlay }) => $.evolve({ open: overlay }),
    ToggledOverlay: ($, { overlay }) =>
      $.evolve({ open: $.model.open === overlay ? null : overlay }),
    ClosedOverlay: ($) => $.evolve({ open: null }),
  },
});
