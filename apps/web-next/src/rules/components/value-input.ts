import type { RuleOp } from "@reeve/contract/catalog";
import type { Schema } from "effect";
import type { Html } from "effect/ui/html";
import type { Choice } from "@reeve/ui-next/choice";
import { ChoicesCombobox } from "@reeve/ui-next/choices-combobox";
import { TextInput } from "@reeve/ui-next/input";
import { ChoicePicker } from "@reeve/ui-next/picker";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { isAmount, isList, isRange, isRecurring, isText, kindOf, valueArity } from "../model.ts";
import type { RuleValue } from "../model.ts";
import { AmountInput } from "./AmountInput.ts";
import { TextsInput } from "./TextsInput.ts";

const BOOLEANS = [
  { value: "true", label: "true" },
  { value: "false", label: "false" },
];

export interface ValueInputOptions<M> {
  readonly key: string;
  readonly field: string;
  readonly op: RuleOp;
  readonly value: RuleValue;
  readonly options: readonly Choice[];
  readonly label: string;
  readonly onChange: (value: Schema.Json) => M;
}

const textsOf = (value: RuleValue): readonly string[] =>
  isList(value) ? value.filter((each) => isText(each)) : [];

const textOf = (value: RuleValue) => {
  if (value === null || value === undefined) {
    return "";
  }

  return isText(value) ? value : JSON.stringify(value);
};

const amounts = <M>(h: Html.H<M>, { key, onChange, op, value }: ValueInputOptions<M>) => {
  if (valueArity(op) !== "range") {
    return AmountInput(h, {
      key,
      props: { amount: isAmount(value) ? value : 0 },
      onEmit: { Updated: ({ amount }) => onChange(amount) },
    });
  }

  const range = isRange(value) ? { num1: value.num1, num2: value.num2 } : { num1: 0, num2: 0 };

  return h.div.class("flex items-center gap-1").children(
    AmountInput(h, {
      key: `${key}:num1`,
      props: { amount: range.num1 },
      onEmit: { Updated: ({ amount }) => onChange({ ...range, num1: amount }) },
    }),
    h.span.class("text-xs text-muted-foreground").children("and"),
    AmountInput(h, {
      key: `${key}:num2`,
      props: { amount: range.num2 },
      onEmit: { Updated: ({ amount }) => onChange({ ...range, num2: amount }) },
    }),
  );
};

const names = <M>(
  h: Html.H<M>,
  { key, label, onChange, op, options, value }: ValueInputOptions<M>,
) =>
  valueArity(op) === "many"
    ? ChoicesCombobox(h, {
        key,
        props: { label, placeholder: "Choose…", items: options, value: textsOf(value) },
        onEmit: { Picked: ({ values }) => onChange(values) },
      })
    : ChoicePicker(h, {
        key,
        props: {
          label,
          placeholder: "Nothing",
          items: options,
          value: isText(value) ? value : null,
        },
        onEmit: { Picked: ({ value: picked }) => onChange(picked) },
      });

const words = <M>(h: Html.H<M>, { key, label, onChange, op, value }: ValueInputOptions<M>) =>
  valueArity(op) === "many"
    ? TextsInput(h, {
        key,
        props: { texts: textsOf(value) },
        onEmit: { Updated: ({ texts }) => onChange(texts) },
      })
    : TextInput(h, { label, value: textOf(value), onUpdate: onChange });

const days = <M>(h: Html.H<M>, options: ValueInputOptions<M>) => {
  const { label, onChange, value } = options;

  if (isRecurring(value)) {
    return TextInput(h, {
      label,
      readOnly: true,
      value: `Repeats ${value.frequency}`,
      onUpdate: onChange,
    });
  }

  return TextInput(h, { label: "Date", type: "date", value: textOf(value), onUpdate: onChange });
};

const truth = <M>(h: Html.H<M>, { key, label, onChange, value }: ValueInputOptions<M>) =>
  ChoiceSelect(h, {
    key,
    props: { items: BOOLEANS, label, value: String(value !== false) },
    onEmit: { Picked: ({ value: picked }) => onChange(picked === "true") },
  });

export const ValueInput = <M>(h: Html.H<M>, options: ValueInputOptions<M>) => {
  if (valueArity(options.op) === "none") {
    return null;
  }

  return {
    id: names,
    text: words,
    amount: amounts,
    date: days,
    boolean: truth,
  }[kindOf(options.field)](h, options);
};
