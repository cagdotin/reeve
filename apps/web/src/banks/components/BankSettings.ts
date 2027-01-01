import type { BankStatus as Status } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Switch } from "@reeve/ui/switch";
import { ofBook, writeTo } from "#api/book-data";
import { BankStatus, UpdateBook } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Group, Groups, Row } from "#settings/components/layout";
import { QueryBody } from "#shell/components/Page";
import { Consents } from "./Consents.ts";
import { KeySetup } from "./KeySetup.ts";
import { LinkRow } from "./LinkRow.ts";

const BankSettingsMessage = UiSchema.TaggedEnum({
  ToggledAutoFetch: { bankAutoSync: Schema.Boolean },
});

const BankSettingsDefinition = Html.component({
  name: "BankSettings",
  model: Schema.Null,
  message: BankSettingsMessage,
  reads: { book: OpenBook },
  queries: {
    status: { query: BankStatus, args: ofBook },
  },
});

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

export const BankSettings = BankSettingsDefinition.make({
  init: () => null,
  update: {
    ToggledAutoFetch: ($, change) =>
      $.run(
        UpdateBook.make(writeTo($.reads.book, { bankAutoSync: change.bankAutoSync })).pipe(
          Command.asNoop,
        ),
      ),
  },
  view: (h) =>
    QueryBody(h, h.queries.status, (status) =>
      Groups(h, [
        Group(h, "Enable Banking", [
          KeySetup(h, {
            key: `key:${status.applicationId ?? "none"}`,
            props: { applicationId: status.applicationId, redirectUrl: status.redirectUrl },
          }),
        ]),
        ...(status.configured
          ? [
              Group(h, "Consents", [Consents(h, { key: "consents", props: { status } })]),
              linkedAccounts(h, status),
              autoFetch(h),
            ]
          : []),
      ]),
    ),
});
