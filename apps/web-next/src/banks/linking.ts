import type {
  BankAccountOffer,
  BankConnection as Connection,
  BankLink,
} from "@reeve/contract/catalog";
import { BankConnection } from "@reeve/contract/catalog";
import type { Account } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { FIRST_COUNTRY } from "./countries.ts";

export const ChoiceSchema = Schema.Struct({
  target: Schema.String,
  name: Schema.String,
  onBudget: Schema.Boolean,
  historyStart: Schema.String,
});

export type Choice = typeof ChoiceSchema.Type;

const ChoicesSchema = Schema.Record(Schema.String, ChoiceSchema);

type Choices = typeof ChoicesSchema.Type;

export const LinkStepSchema = UiSchema.TaggedEnum({
  Choosing: { country: Schema.String, filter: Schema.String },
  Approving: { bank: Schema.String, url: Schema.String, address: Schema.String },
  Mapping: { connection: BankConnection, choices: ChoicesSchema },
});

export type LinkStep = typeof LinkStepSchema.Type;

export const choosing = (): LinkStep =>
  LinkStepSchema.Choosing({ country: FIRST_COUNTRY, filter: "" });

export const approving = (bank: string, url: string): LinkStep =>
  LinkStepSchema.Approving({ bank, url, address: "" });

export const mapping = (connection: Connection): LinkStep =>
  LinkStepSchema.Mapping({ connection, choices: {} });

export const LEAVE_OUT = "none";

export const NEW_ACCOUNT = "new";

export const offerName = ({ iban, id, name }: BankAccountOffer) => name ?? iban ?? id;

export const choiceOf = (choices: Choices, offer: BankAccountOffer): Choice =>
  choices[offer.id] ?? {
    target: LEAVE_OUT,
    name: offerName(offer),
    onBudget: true,
    historyStart: "",
  };

export const feedOf = (links: readonly BankLink[], offer: BankAccountOffer) =>
  links.find(({ providerAccount }) => providerAccount === offer.id);

export const feedTargets = (
  accounts: readonly Pick<Account, "closed" | "id" | "name">[],
  links: readonly Pick<BankLink, "account">[],
) => {
  const taken = new Set(links.map(({ account }) => account));

  return [
    { value: LEAVE_OUT, label: "Leave out" },
    { value: NEW_ACCOUNT, label: "A new account" },
    ...accounts.flatMap(({ closed, id, name }) =>
      closed || taken.has(id) ? [] : [{ value: id, label: name }],
    ),
  ];
};

export const LinkRequestSchema = Schema.Struct({
  connection: Schema.String,
  providerAccount: Schema.String,
  account: Schema.optionalKey(Schema.String),
  name: Schema.optionalKey(Schema.String),
  onBudget: Schema.optionalKey(Schema.Boolean),
  historyStart: Schema.optionalKey(Schema.String),
});

export type LinkRequest = typeof LinkRequestSchema.Type;

const targetOf = ({ name, onBudget, target }: Choice) =>
  target === NEW_ACCOUNT ? { name, onBudget } : { account: target };

export const linkRequests = (
  connection: Connection,
  links: readonly BankLink[],
  choices: Choices,
): readonly LinkRequest[] =>
  connection.accounts.flatMap((offer) => {
    const choice = choiceOf(choices, offer);

    if (feedOf(links, offer) !== undefined || choice.target === LEAVE_OUT) {
      return [];
    }

    const request = {
      connection: connection.id,
      providerAccount: offer.id,
      ...targetOf(choice),
    };

    return [
      choice.historyStart === "" ? request : { ...request, historyStart: choice.historyStart },
    ];
  });
