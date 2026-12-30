import { RuleActivity } from "@reeve/contract/catalog";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";
import { RuleDraftSchema } from "./draft.ts";

export const RuleRequestSchema = UiSchema.TaggedEnum({
  Editing: { rule: RuleDraftSchema },
  Matching: { rule: RuleActivity },
});

export type RuleRequest = typeof RuleRequestSchema.Type;

export const rulePane = definePane(RuleRequestSchema);
