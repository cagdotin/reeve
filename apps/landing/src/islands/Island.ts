import { Match, Schema } from "effect";
import { Html } from "effect/ui/html";
import { Tile } from "#demos/Tile";
import { Faq } from "#islands/Faq";
import { IslandNameSchema } from "#islands/names";
import { Screens } from "#islands/Screens";
import { ThemeSwitch } from "#islands/ThemeSwitch";
import { Steward } from "#steward/Steward";

export const Island = Html.component({
  name: "Island",
  props: Schema.Struct({ name: IslandNameSchema }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Match.value(h.props.name).pipe(
      Match.when("screens", () => Screens(h, {})),
      Match.when("steward", () => Steward(h, {})),
      Match.when("faq", () => Faq(h, {})),
      Match.when("theme", () => ThemeSwitch(h, {})),
      Match.orElse((name) => Tile(h, { props: { name } })),
    ),
});
