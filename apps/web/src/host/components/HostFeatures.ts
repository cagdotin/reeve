import { Schema } from "effect";
import { Html } from "effect/ui/html";

export const HostFeaturesSchema = Schema.Struct({
  steward: Schema.Boolean,
  theme: Schema.Boolean,
  searchKey: Schema.Boolean,
  watches: Schema.Boolean,
  elsewhere: Schema.Boolean,
  noInlineStyles: Schema.Boolean,
});

type Features = typeof HostFeaturesSchema.Type;

export const ON_ITS_OWN: Features = {
  steward: false,
  theme: false,
  searchKey: false,
  watches: false,
  elsewhere: false,
  noInlineStyles: false,
};

export const HostFeatures = Html.component({
  name: "HostFeatures",
  props: Schema.Struct({ given: HostFeaturesSchema }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => props.given,
}).make({ init: () => null, update: ($) => $.model });
