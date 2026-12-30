import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { ReturnFocus } from "@reeve/ui-next/return-focus";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { approving, choosing, mapping } from "../linking.ts";
import type { LinkStep } from "../linking.ts";
import { BeginBankLink } from "../services/BeginBankLink.ts";
import { CompleteBankLink } from "../services/CompleteBankLink.ts";
import { connection, link } from "../testing/fixtures.ts";
import { LinkBankDialog, LinkBankDialogEvents } from "./LinkBankDialog.ts";

const button = (name: string) => HtmlLocator.role("button", { name });

const dialog = (name: string) => HtmlLocator.role("dialog", { name });

const opened = Effect.fnUntraced(function* opened(start: LinkStep) {
  const scene = yield* HtmlScene.make(LinkBankDialog, { open: true, start });

  return scene
    .shared(OpenBook, book)
    .loaded("accounts", [])
    .loaded("status", {
      configured: true,
      applicationId: "app",
      redirectUrl: null,
      connections: [connection],
      links: [link],
    })
    .expectMount(ReturnFocus({ open: true }));
});

const lost = new HttpApiClientError.HttpApiClientError({ kind: "TransportError" });

describe("linking a bank", () => {
  it.effect("goes from the bank to its approval to its accounts in one dialog", () =>
    Effect.gen(function* links() {
      const scene = yield* opened(choosing());

      scene
        .loaded("banks", [
          { name: "Erste Bank", country: "AT", maximumConsentDays: 180 },
          { name: "Revolut", country: "AT", maximumConsentDays: null },
        ])
        .type(HtmlLocator.role("textbox", { name: "Find a bank" }), "erste")
        .expect(button("Revolut"))
        .toBeAbsent()
        .click(button("Erste Bank"))
        .resolve(BeginBankLink, { connection: "c1", url: "https://bank.test/approve" })
        .expect(dialog("Approve at Erste Bank"))
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Open Erste Bank" }))
        .toHaveAttribute("href", "https://bank.test/approve")
        .type(HtmlLocator.label("Address you landed on"), " https://localhost/reeve?code=1 ")
        .click(button("Continue"))
        .expectExact(
          CompleteBankLink.make({
            params: { book: "b1" },
            payload: { redirectUrl: "https://localhost/reeve?code=1" },
          }),
        )
        .resolve(CompleteBankLink, connection)
        .expect(dialog("Link accounts at Erste Bank"))
        .toExist();
    }),
  );

  it.effect("stays on the step and says why when the bank refuses", () =>
    Effect.gen(function* refuses() {
      const scene = yield* opened(approving("Erste Bank", "https://bank.test"));

      scene
        .type(HtmlLocator.label("Address you landed on"), "nonsense")
        .click(button("Continue"))
        .fail(CompleteBankLink, lost)
        .resolve(Notify, Component.noop)
        .expect(dialog("Approve at Erste Bank"))
        .toExist();
    }),
  );

  it.effect("cannot link before an account has a place, and Done closes it", () =>
    Effect.gen(function* waits() {
      const scene = yield* opened(mapping(connection));

      scene
        .expect(button("Link and fetch"))
        .toBeDisabled()
        .click(button("Done"))
        .emitted(LinkBankDialogEvents.Closed())
        .expectNone();
    }),
  );
});
