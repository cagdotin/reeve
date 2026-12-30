import type { rules } from "@reeve/contract/catalog";

type RuleInput = (typeof rules)["create_rule"]["input"]["Type"];

export type RuleCondition = RuleInput["conditions"][number];

export type RuleAction = RuleInput["actions"][number];

export type RuleStage = NonNullable<RuleInput["stage"]>;

export type RuleEntity = (typeof rules)["get_rule"]["success"]["Type"];

export interface StoredCondition {
  readonly field: string;
  readonly op: string;
  readonly value: unknown;
  readonly options?: unknown;
}

export interface StoredAction {
  readonly op: string;
  readonly field?: unknown;
  readonly value?: unknown;
  readonly template?: unknown;
  readonly formula?: unknown;
  readonly splitIndex?: unknown;
  readonly method?: unknown;
  readonly options?: unknown;
}

export interface StoredRule {
  readonly id: string;
  readonly stage: RuleStage;
  readonly conditionsOp: "and" | "or";
  readonly conditions: readonly StoredCondition[];
  readonly actions: readonly StoredAction[];
}
