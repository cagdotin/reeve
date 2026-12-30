import { BankConnection } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { BankStatus } from "#accounts/queries/BankStatus";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { COUNTRIES } from "../countries.ts";
import {
  approving,
  choiceOf,
  ChoiceSchema,
  feedOf,
  feedTargets,
  LinkRequestSchema,
  linkRequests,
  LinkStepSchema,
  mapping,
} from "../linking.ts";
import { ListBanks } from "../queries/ListBanks.ts";
import { BeginBankLink } from "../services/BeginBankLink.ts";
import { CompleteBankLink } from "../services/CompleteBankLink.ts";
import { LinkAccounts } from "../services/LinkAccounts.ts";
import { OfferFields } from "./OfferFields.ts";

type Choosing = typeof LinkStepSchema.cases.Choosing.Type;

const isChoosing = LinkStepSchema.is("Choosing");

type Approving = typeof LinkStepSchema.cases.Approving.Type;

const isApproving = LinkStepSchema.is("Approving");

type Mapping = typeof LinkStepSchema.cases.Mapping.Type;

const isMapping = LinkStepSchema.is("Mapping");

const LinkBankDialogMessage = UiSchema.TaggedEnum({
  PickedCountry: { country: Schema.String },
  UpdatedFilter: { filter: Schema.String },
  ClickedBank: { bank: Schema.String, country: Schema.String },
  SucceededBegin: { bank: Schema.String, url: Schema.String },
  UpdatedAddress: { address: Schema.String },
  SubmittedAddress: {},
  SucceededComplete: { connection: BankConnection },
  ChangedChoice: { offer: Schema.String, choice: ChoiceSchema },
  SubmittedAccounts: { requests: Schema.Array(LinkRequestSchema) },
  FailedStep: FailureSchema.fields,
  Closed: {},
});

export const LinkBankDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

const LinkBankDialogDefinition = Html.component({
  name: "LinkBankDialog",
  props: Schema.Struct({ open: Schema.Boolean, start: LinkStepSchema }),
  model: LinkStepSchema,
  message: LinkBankDialogMessage,
  events: LinkBankDialogEvents,
  reads: { book: OpenBook },
  queries: {
    banks: {
      query: ListBanks,
      args: ({ model, props }) =>
        props.open && isChoosing(model) ? { query: { country: model.country } } : undefined,
    },
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) },
    status: { query: BankStatus, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
});

const failed = (problem: { readonly message: string }) =>
  LinkBankDialogMessage.FailedStep(describeFailure(problem));

const CLOSED: typeof LinkBankDialogMessage.Type = LinkBankDialogMessage.Closed();

const DIALOG = {
  key: "link-bank",
  class: "max-w-lg",
  onClose: CLOSED,
} as const;

const cancel = LinkBankDialogDefinition.fragment((h, label: string) =>
  Button(h, { variant: "ghost" }).on("click", LinkBankDialogMessage.Closed()).children(label),
);

const chooseBank = LinkBankDialogDefinition.fragment((h, { country, filter }: Choosing) => {
  const { banks } = h.queries;
  const wanted = filter.trim().toLowerCase();
  const failure = AsyncResult.isFailure(banks) ? AsyncResult.error(banks) : Option.none();

  const shown = AsyncResult.getOrElse(banks, () => []).filter(
    (bank) => bank.country === country && bank.name.toLowerCase().includes(wanted),
  );

  return Dialog(h, {
    ...DIALOG,
    open: h.props.open,
    title: "Add a bank",
    description: "The bank asks you to approve read-only access. reeve can never move money.",
    panelClass: "flex flex-col gap-3",
    children: [
      ChoiceSelect(h, {
        key: "country",
        props: { label: "Country", items: COUNTRIES, value: country },
        onEmit: { Picked: ({ value }) => LinkBankDialogMessage.PickedCountry({ country: value }) },
      }),
      TextInput(h, {
        label: "Find a bank",
        placeholder: "Find a bank",
        value: filter,
        onUpdate: (next) => LinkBankDialogMessage.UpdatedFilter({ filter: next }),
      }),
      Option.match(failure, {
        onNone: () => null,
        onSome: (problem) =>
          h.p
            .class("text-sm text-destructive-foreground")
            .children(describeFailure(problem).message),
      }),
      h.ul.class("flex flex-col").children(
        shown.map(({ name }) =>
          h.li.key(name).children(
            Button(h, {
              variant: "ghost",
              class: "w-full justify-start",
              disabled: h.isRunning(BeginBankLink),
            })
              .on("click", LinkBankDialogMessage.ClickedBank({ bank: name, country }))
              .children(name),
          ),
        ),
      ),
    ],
  });
});

const approve = LinkBankDialogDefinition.fragment((h, { address, bank, url }: Approving) =>
  Dialog(h, {
    ...DIALOG,
    open: h.props.open,
    title: `Approve at ${bank}`,
    description:
      "Sign in and approve there. The bank then sends you to an address that may show an error page. That is fine: copy the whole address from the address bar and paste it here.",
    panelClass: "flex flex-col gap-4",
    onSubmit: LinkBankDialogMessage.SubmittedAddress(),
    children: [
      ButtonLink(h, url, { variant: "outline" })
        .attrs({ target: "_blank", rel: "noreferrer" })
        .children(`Open ${bank}`),
      LabeledField(h, "Address you landed on", (id) =>
        TextInput(h, {
          id,
          required: true,
          placeholder: "https://localhost/reeve?code=…",
          value: address,
          onUpdate: (next) => LinkBankDialogMessage.UpdatedAddress({ address: next }),
        }),
      ),
    ],
    footer: [
      cancel(h, "Cancel"),
      Button(h, {
        type: "submit",
        disabled: address.trim() === "" || h.isRunning(CompleteBankLink),
      }).children("Continue"),
    ],
  }),
);

const mapAccounts = LinkBankDialogDefinition.fragment((h, { choices, connection }: Mapping) => {
  const accounts = AsyncResult.getOrElse(h.queries.accounts, () => []);
  const { links } = AsyncResult.getOrElse(h.queries.status, () => ({ links: [] }));
  const requests = linkRequests(connection, links, choices);

  return Dialog(h, {
    ...DIALOG,
    open: h.props.open,
    title: `Link accounts at ${connection.bank}`,
    description:
      "Accounts linked before carry over by themselves. For an account that already has transactions, fetches start the day after its latest one unless you choose a day.",
    panelClass: "flex flex-col gap-4",
    onSubmit: LinkBankDialogMessage.SubmittedAccounts({ requests }),
    children: connection.accounts.map((offer) =>
      OfferFields(h, {
        key: offer.id,
        props: {
          offer,
          feeds: feedOf(links, offer)?.accountName ?? null,
          choice: choiceOf(choices, offer),
          targets: feedTargets(accounts, links),
        },
        onEmit: {
          Changed: ({ choice }) => LinkBankDialogMessage.ChangedChoice({ offer: offer.id, choice }),
        },
      }),
    ),
    footer: [
      cancel(h, "Done"),
      Button(h, {
        type: "submit",
        disabled: requests.length === 0 || h.isRunning(LinkAccounts),
      }).children("Link and fetch"),
    ],
  });
});

export const LinkBankDialog = LinkBankDialogDefinition.make({
  init: ($) => $.props.start,
  update: {
    PickedCountry: ($, { country }) =>
      isChoosing($.model) ? $.set({ ...$.model, country }) : $.model,
    UpdatedFilter: ($, { filter }) =>
      isChoosing($.model) ? $.set({ ...$.model, filter }) : $.model,
    ClickedBank: ($, { bank, country }) =>
      $.run(
        BeginBankLink.make(writeTo($.reads.book, { bank, country })).pipe(
          Command.match({
            onSuccess: ({ url }) => LinkBankDialogMessage.SucceededBegin({ bank, url }),
            onFailure: failed,
          }),
        ),
      ),
    SucceededBegin: ($, { bank, url }) => $.set(approving(bank, url)),
    UpdatedAddress: ($, { address }) =>
      isApproving($.model) ? $.set({ ...$.model, address }) : $.model,
    SubmittedAddress: ($) =>
      isApproving($.model)
        ? $.run(
            CompleteBankLink.make(
              writeTo($.reads.book, { redirectUrl: $.model.address.trim() }),
            ).pipe(
              Command.match({
                onSuccess: (connection) => LinkBankDialogMessage.SucceededComplete({ connection }),
                onFailure: failed,
              }),
            ),
          )
        : $.model,
    SucceededComplete: ($, { connection }) => $.set(mapping(connection)),
    ChangedChoice: ($, { choice, offer }) =>
      isMapping($.model)
        ? $.set({ ...$.model, choices: { ...$.model.choices, [offer]: choice } })
        : $.model,
    SubmittedAccounts: ($, { requests }) =>
      requests.length === 0
        ? $.model
        : $.run(
            LinkAccounts.make({ book: $.reads.book.id, requests }).pipe(
              Command.match({
                onSuccess: () => LinkBankDialogMessage.Closed(),
                onFailure: failed,
              }),
            ),
          ),
    FailedStep: ($, problem) => $.run(notifyFailure(problem)),
    Closed: ($) => $.emit(LinkBankDialogEvents.Closed()),
  },
  view: (h, step) =>
    LinkStepSchema.match(step, {
      Choosing: (at) => chooseBank(h, at),
      Approving: (at) => approve(h, at),
      Mapping: (at) => mapAccounts(h, at),
    }),
});
