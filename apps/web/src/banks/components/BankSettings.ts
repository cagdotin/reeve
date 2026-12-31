import type { BankStatus as Status } from "@reeve/contract/catalog";
import { Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Switch } from "@reeve/ui/switch";
import { BankStatus, UpdateBook } from "#api/operations";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { Group, Groups, Row } from "#settings/components/layout";
import { QueryBody } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import { choosing, LinkStepSchema } from "../linking.ts";
import { ListBanks } from "../queries/ListBanks.ts";
import { LinkAccounts } from "../services/LinkAccounts.ts";
import { ConsentRow } from "./ConsentRow.ts";
import { KeySetup } from "./KeySetup.ts";
import { LinkBankDialog } from "./LinkBankDialog.ts";
import { LinkRow } from "./LinkRow.ts";

const BankSettingsMessage = UiSchema.TaggedEnum({
  RequestedStep: { step: LinkStepSchema },
  ClosedDialog: {},
  ToggledAutoFetch: { bankAutoSync: Schema.Boolean },
  FailedSetting: FailureSchema.fields,
});

const BankSettingsDefinition = Html.component({
  name: "BankSettings",
  model: Schema.Struct({ open: Schema.Boolean, opened: Schema.Finite, start: LinkStepSchema }),
  message: BankSettingsMessage,
  reads: { book: OpenBook },
  queries: {
    status: { query: BankStatus, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
});

const consents = BankSettingsDefinition.fragment((h, { connections, links }: Status) =>
  Group(h, "Consents", [
    ...connections.map((connection) =>
      ConsentRow(h, {
        key: connection.id,
        props: {
          connection,
          linked: links.filter((link) => link.connection === connection.id).length,
        },
        onEmit: { RequestedStep: ({ step }) => BankSettingsMessage.RequestedStep({ step }) },
      }),
    ),
    h.div
      .key("add")
      .class("py-4")
      .children(
        Button(h)
          .on("click", BankSettingsMessage.RequestedStep({ step: choosing() }))
          .children("Add a bank…"),
      ),
  ]),
);

const linkedAccounts = BankSettingsDefinition.fragment((h, { links }: Status) =>
  Group(
    h,
    "Linked accounts",
    links.length === 0
      ? [
          h.p
            .class("py-4 text-sm text-muted-foreground")
            .children("No account is fed from a bank yet."),
        ]
      : links.map((link) => LinkRow(h, { key: link.account, props: { link } })),
  ),
);

const autoFetch = BankSettingsDefinition.fragment((h) =>
  Group(h, "Fetching", [
    Row(h, {
      label: "Fetch by itself",
      hint: "While reeve runs, fetch each linked account about every 6 hours. A bank allows 4 fetches a day when nobody is there, so reeve stays below that.",
      control: Switch(h, {
        label: "Fetch by itself",
        checked: h.reads.book.settings.bankAutoSync,
        onToggle: (bankAutoSync) => BankSettingsMessage.ToggledAutoFetch({ bankAutoSync }),
      }),
    }),
  ]),
);

const BankSettingsNoDeps = BankSettingsDefinition.make({
  init: () => ({ open: false, opened: 0, start: choosing() }),
  update: {
    RequestedStep: ($, { step }) =>
      $.evolve({ open: true, opened: (opened) => opened + 1, start: () => step }),
    ClosedDialog: ($) => $.evolve({ open: false }),
    ToggledAutoFetch: ($, change) =>
      $.run(
        UpdateBook.make(writeTo($.reads.book, { bankAutoSync: change.bankAutoSync })).pipe(
          Command.match({
            onSuccess: () => Component.noop,
            onFailure: (problem) => BankSettingsMessage.FailedSetting(describeFailure(problem)),
          }),
        ),
      ),
    FailedSetting: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { open, opened, start }) =>
    QueryBody(h, h.queries.status, (status) =>
      Groups(h, [
        KeySetup(h, {
          key: `key:${status.applicationId ?? "none"}`,
          props: { applicationId: status.applicationId, redirectUrl: status.redirectUrl },
        }),
        ...(status.configured
          ? [consents(h, status), linkedAccounts(h, status), autoFetch(h)]
          : []),
        LinkBankDialog(h, {
          key: `link:${opened}`,
          props: { open, start },
          onEmit: { Closed: () => BankSettingsMessage.ClosedDialog() },
        }),
      ]),
    ),
});

const banksLayer = Layer.mergeAll(LinkAccounts.layer, ListBanks.layer);

export const BankSettings = BankSettingsNoDeps.pipe(Component.provide(banksLayer));
