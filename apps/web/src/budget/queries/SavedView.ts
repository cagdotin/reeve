import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { Preferences } from "#preferences/services/Preferences";
import { FoldingSchema, readFolded } from "../folding.ts";
import { savedMonthCount } from "../months.ts";

export const SavedViewSchema = Schema.Struct({ count: Schema.Finite, folding: FoldingSchema });

export class SavedView extends Query.Service<SavedView>()("budget/SavedView", {
  args: {},
  success: SavedViewSchema,
  staleTime: "Infinity",
  idleTimeToLive: 0,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* savedView() {
      const { get } = yield* Preferences;

      return Effect.fnUntraced(function* read() {
        return {
          count: savedMonthCount(yield* get("budgetMonths")),
          folding: {
            groups: readFolded(yield* get("collapsedGroups")),
            rows: readFolded(yield* get("collapsedCategories")),
          },
        };
      });
    }),
  );
}
