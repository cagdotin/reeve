import type { WidgetConfig } from "@reeve/contract/catalog";
import { Match } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { localSettings } from "../widget-draft.ts";
import type { WidgetType } from "../widget-specs.ts";
import { AccountBalances } from "./AccountBalances.ts";
import { CategoryPace } from "./CategoryPace.ts";
import { ComingUp } from "./ComingUp.ts";
import { LatestTransactions } from "./LatestTransactions.ts";
import { Markdown } from "./Markdown.ts";
import { MonthStatus } from "./MonthStatus.ts";
import type { Target } from "./widget-result.ts";

interface LocalWidgetOptions<M> {
  readonly type: WidgetType;
  readonly config: WidgetConfig | null;
  readonly target: Target | null;
  readonly guard: { readonly key: string; readonly fallback: () => View.Content<M> };
}

export const LocalWidget = <M>(
  h: Html.H<M>,
  { config, guard, target, type }: LocalWidgetOptions<M>,
) => {
  const { content, daysAhead, limit, text_align: align } = localSettings(config);
  return Match.value(type).pipe(
    Match.when("home-insight", () => MonthStatus(h, guard)),
    Match.when("category-pace", () => CategoryPace(h, { ...guard, props: { limit } })),
    Match.when("account-balances", () => AccountBalances(h, guard)),
    Match.when("upcoming-transactions", () =>
      ComingUp(h, { ...guard, props: { daysAhead, limit, target } }),
    ),
    Match.when("recent-transactions", () =>
      LatestTransactions(h, { ...guard, props: { limit, target } }),
    ),
    Match.orElse(() => Markdown(h, content ?? "", align)),
  );
};
