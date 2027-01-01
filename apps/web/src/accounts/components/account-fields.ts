import type { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui/checkbox";
import { Label, LabeledField, TextField } from "@reeve/ui/field";
import { ChoiceSelect } from "@reeve/ui/select";
import type { AccountDraft } from "../account-draft.ts";

const TYPES = [
  { value: "asset", label: "Asset: checking, savings, cash, investments" },
  { value: "liability", label: "Liability: credit card, loan, mortgage" },
] as const;

interface AccountFieldsOptions<M> {
  readonly draft: AccountDraft;
  readonly autofocus: boolean;
  readonly onChange: (change: Partial<AccountDraft>) => M;
}

export const accountFields = <M>(
  h: Parameters<typeof LabeledField<M, never>>[0] & Html.H<M>,
  { autofocus, draft, onChange }: AccountFieldsOptions<M>,
) => [
  TextField(h, "Name", {
    value: draft.name,
    autofocus,
    onUpdate: (name) => onChange({ name }),
  }),
  LabeledField(h, "Type", () =>
    ChoiceSelect(h, {
      key: "type",
      items: TYPES,
      value: draft.type,
      label: "Type",
      onPick: (type) => onChange({ type }),
    }),
  ),
  TextField(
    h,
    "Balance today",
    {
      value: draft.balance,
      inputMode: "decimal",
      placeholder: draft.type === "liability" ? "-1,200.00 owed" : "0.00",
      onUpdate: (balance) => onChange({ balance }),
    },
    draft.type === "liability"
      ? h.p.class("text-xs text-muted-foreground").children("Type what you owe with a minus sign.")
      : null,
  ),
  Label(h, "font-normal").children(
    Checkbox(h, {
      key: "off-budget",
      checked: draft.offBudget,
      onToggle: (offBudget) => onChange({ offBudget }),
    }),
    "Off budget: track its balance without budgeting it (investments, loans)",
  ),
];
