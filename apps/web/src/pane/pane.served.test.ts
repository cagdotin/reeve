import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { today } from "@reeve/contract/rules";
import { FillSlot } from "#shell/services/FrameSlots";
import { newBook } from "#testing/served-app";

const button = (name: string) => HtmlLocator.role("button", { name });

const pane = Locator.attr("data-slot", "pane-title");

const asked = HtmlLocator.role("alertdialog", { name: "Save your changes?" });

const bookWithPayees = Effect.gen(function* bookWithPayees() {
  const { open, run } = yield* newBook;
  const { id: checking } = yield* run("create_account", { name: "Checking", balance: 100_000 });
  for (const payee of ["Grocer", "Bakery"]) {
    yield* run("create_transaction", { account: checking, date: today(), amount: -1000, payee });
  }
  return { open, checking };
});

it.live("a clean editor closes and opens another row without asking", () =>
  Effect.gen(function* swaps() {
    const { open } = yield* bookWithPayees;
    const page = yield* open("/payees");
    for (const name of ["Grocer", "Bakery"]) {
      yield* page.click(button(name));
      yield* page.expect(pane).toHaveText(`Edit ${name}`);
      yield* page.expect(asked).toBeAbsent();
    }
    yield* page.click(button("Close panel"));
    yield* page.expect(pane).toBeAbsent();
    yield* page.expect(asked).toBeAbsent();
  }),
);

it.live("a save that fails keeps the editor open with the error inside the pane", () =>
  Effect.gen(function* fails() {
    const { checking, open } = yield* bookWithPayees;
    const page = yield* open(`/accounts/${checking}`);
    const payment = HtmlLocator.role("textbox", { name: "Payment" });
    yield* page.click(button("Grocer"));
    yield* page.type(payment, "lots");
    yield* page.click(button("Close panel"));
    yield* page.click(button("Save and continue"));
    yield* page.expect(HtmlLocator.role("alert")).toHaveText(/The amount is not a number/u);
    yield* page.expectMount(FillSlot({ slot: "pane-alerts" }));
    yield* page.expect(pane).toHaveText("Transaction");
    yield* page.expect(payment).toHaveValue("lots");
    yield* page.expect(asked).toBeAbsent();
  }),
);
