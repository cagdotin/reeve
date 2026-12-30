import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { Dialog } from "@reeve/ui-next/dialog";
import { Label, LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { parseMoney } from "#books/format";
import { Navigation } from "#navigation";
import { notifyFailure } from "#toasts/services/Notify";
import { CreateAccount } from "../services/CreateAccount.ts";

const TYPES = [
  { value: "asset", label: "Asset: checking, savings, cash, investments" },
  { value: "liability", label: "Liability: credit card, loan, mortgage" },
] as const;

const AccountTypeSchema = Schema.Literals(["asset", "liability"]);

const isAccountType = Schema.is(AccountTypeSchema);

const AccountDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  PickedType: { value: Schema.String },
  UpdatedBalance: { balance: Schema.String },
  ToggledOffBudget: { offBudget: Schema.Boolean },
  Submitted: {},
  Closed: {},
  SucceededCreateAccount: { account: Schema.String },
  FailedCreateAccount: FailureSchema.fields,
});

export const AccountDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

const BLANK = { name: "", type: "asset", offBudget: false, balance: "" } as const;

export const AccountDialog = Html.component({
  name: "AccountDialog",
  props: Schema.Struct({ open: Schema.Boolean }),
  model: Schema.Struct({
    name: Schema.String,
    type: AccountTypeSchema,
    offBudget: Schema.Boolean,
    balance: Schema.String,
  }),
  message: AccountDialogMessage,
  events: AccountDialogEvents,
  reads: { book: OpenBook },
}).make({
  init: () => BLANK,
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    PickedType: ($, { value }) => (isAccountType(value) ? $.evolve({ type: value }) : $.model),
    UpdatedBalance: ($, { balance }) => $.evolve({ balance }),
    ToggledOffBudget: ($, { offBudget }) => $.evolve({ offBudget }),
    Submitted: ($) => {
      const { balance, name, offBudget, type } = $.model;
      const amount = balance.trim() === "" ? 0 : parseMoney($.reads.book, balance);

      return name.trim() === "" || amount === null
        ? $.model
        : $.run(
            CreateAccount.make(
              writeTo($.reads.book, {
                name: name.trim(),
                type,
                onBudget: !offBudget,
                balance: amount,
                date: today(),
              }),
            ).pipe(
              Command.match({
                onSuccess: ({ id }) => AccountDialogMessage.SucceededCreateAccount({ account: id }),
                onFailure: (problem) =>
                  AccountDialogMessage.FailedCreateAccount(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(AccountDialogEvents.Closed()),
    SucceededCreateAccount: ($, { account }) =>
      $.set(BLANK)
        .emit(AccountDialogEvents.Closed())
        .run(Navigation.Register.push({ params: { account } }).pipe(Command.asNoop)),
    FailedCreateAccount: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const unreadable =
      model.balance.trim() !== "" && parseMoney(h.reads.book, model.balance) === null;

    return Dialog(h, {
      key: "account",
      open: h.props.open,
      title: "Add account",
      description:
        "A starting balance is booked against opening balances; on a budget account it becomes money to budget.",
      class: "max-w-md",
      panelClass: "grid gap-4",
      onClose: AccountDialogMessage.Closed(),
      onSubmit: AccountDialogMessage.Submitted(),
      children: [
        LabeledField(h, "Name", (id) =>
          TextInput(h, {
            id,
            value: model.name,
            autofocus: true,
            onUpdate: (name) => AccountDialogMessage.UpdatedName({ name }),
          }),
        ),
        LabeledField(h, "Type", () =>
          ChoiceSelect(h, {
            key: "type",
            props: { items: TYPES, value: model.type, label: "Type" },
            onEmit: { Picked: ({ value }) => AccountDialogMessage.PickedType({ value }) },
          }),
        ),
        LabeledField(h, "Balance today", (id) =>
          TextInput(h, {
            id,
            value: model.balance,
            inputMode: "decimal",
            placeholder: model.type === "liability" ? "-1,200.00 owed" : "0.00",
            onUpdate: (balance) => AccountDialogMessage.UpdatedBalance({ balance }),
          }),
        ),
        Label(h, "font-normal").children(
          Checkbox(h, {
            key: "off-budget",
            checked: model.offBudget,
            onToggle: (offBudget) => AccountDialogMessage.ToggledOffBudget({ offBudget }),
          }),
          "Off budget: track its balance without budgeting it (investments, loans)",
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", AccountDialogMessage.Closed())
          .children("Cancel"),
        Button(h, {
          type: "submit",
          disabled: model.name.trim() === "" || unreadable,
          loading: h.isRunning(CreateAccount),
        }).children("Add account"),
      ],
    });
  },
});
