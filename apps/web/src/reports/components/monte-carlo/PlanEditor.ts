import { monteCarloConfigFromMeta } from "@reeve/contract/monte-carlo";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ChoiceSchema } from "@reeve/ui/choice";
import { surfaceClass } from "@reeve/ui/surface";
import { OutlineToggles } from "@reeve/ui/toggle-group";
import { TAB_HELP, TABS } from "../../monte-carlo/choices.ts";
import { PlanEdit } from "../../monte-carlo/plan.ts";
import type { PlanEditValue } from "../../monte-carlo/plan.ts";
import { MonteCarloSettings } from "../../settings.ts";
import { Contributions } from "./Contributions.ts";
import { IncomeStreams } from "./IncomeStreams.ts";
import { InvestmentPots } from "./InvestmentPots.ts";
import { PlanDetails } from "./PlanDetails.ts";
import { SpendingPhases } from "./SpendingPhases.ts";
import { TaxBands } from "./TaxBands.ts";

const TabSchema = Schema.Literals([
  "plan",
  "pots",
  "income",
  "contributions",
  "withdrawals",
  "tax",
]);

const PlanEditorMessage = UiSchema.TaggedEnum({
  PickedTab: { tab: TabSchema },
  EditedPlan: { edit: PlanEdit },
});

export const PlanEditorEvents = UiSchema.TaggedEnum({ Edited: { edit: PlanEdit } });

export const PlanEditor = Html.component({
  name: "PlanEditor",
  props: Schema.Struct({ plan: MonteCarloSettings, accounts: Schema.Array(ChoiceSchema) }),
  model: Schema.Struct({ tab: TabSchema }),
  message: PlanEditorMessage,
  events: PlanEditorEvents,
}).make({
  init: () => ({ tab: "plan" }),
  update: {
    PickedTab: ($, { tab }) => $.evolve({ tab }),
    EditedPlan: ($, { edit }) => $.emit(PlanEditorEvents.Edited({ edit })),
  },
  view: (h, { tab }) => {
    const options = {
      plan: monteCarloConfigFromMeta(h.props.plan),
      onEdit: (edit: PlanEditValue) => PlanEditorMessage.EditedPlan({ edit }),
    };

    const shown = {
      plan: () => PlanDetails(h, options),
      pots: () => InvestmentPots(h, { ...options, accounts: h.props.accounts }),
      income: () => IncomeStreams(h, options),
      contributions: () => Contributions(h, options),
      withdrawals: () => SpendingPhases(h, options),
      tax: () => TaxBands(h, options),
    };

    return h.section
      .class(surfaceClass("card", "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 p-4"))
      .children(
        h.div.class("no-scrollbar -m-1 overflow-x-auto p-1").children(
          OutlineToggles(h, {
            key: "tab",
            label: "Configuration",
            items: TABS,
            value: tab,
            onPick: (picked) => PlanEditorMessage.PickedTab({ tab: picked }),
          }),
        ),
        h.p.class("text-sm text-muted-foreground").children(TAB_HELP[tab]),
        h.div.key(tab).class("contents").children(shown[tab]()),
      );
  },
});
