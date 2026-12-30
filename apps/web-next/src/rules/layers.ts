import { Layer } from "effect";
import { ListCategories } from "#categories/queries/ListCategories";
import { ListPayees } from "#payees/queries/ListPayees";
import { ListSchedules } from "#schedules/queries/ListSchedules";
import { ListRules } from "./queries/ListRules.ts";
import { PreviewRule } from "./queries/PreviewRule.ts";
import { RulesBehind } from "./queries/RulesBehind.ts";
import { ApplyRules } from "./services/ApplyRules.ts";
import { CreateRule } from "./services/CreateRule.ts";
import { UpdateRule } from "./services/UpdateRule.ts";

export const ruleEditorLayer = Layer.mergeAll(
  ApplyRules.layer,
  CreateRule.layer,
  ListCategories.layer,
  ListPayees.layer,
  ListRules.layer,
  ListSchedules.layer,
  PreviewRule.layer,
  UpdateRule.layer,
);

export const transactionRulesLayer = Layer.mergeAll(
  ListCategories.layer,
  ListPayees.layer,
  RulesBehind.layer,
);
