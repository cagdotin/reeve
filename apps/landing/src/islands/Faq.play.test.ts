import { layer } from "@effect/vitest";
import { Effect, Option } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { Faq, ReadLinkedQuestion } from "#islands/Faq";

const { role } = HtmlLocator;

const question = (name: string) => role("button", { name });

const search = role("searchbox", { name: "Search questions" });

const receipts = question("Can my agent add receipts?");

const free = question("Is reeve really free?");

layer(TestHost.layer(), { buildPerTest: true })("Faq", (it) => {
  it.effect("opens one answer at a time", () =>
    Effect.gen(function* opens() {
      const play = yield* HtmlPlay.make(Faq, {});

      yield* play.click(free);
      yield* play.click(receipts);
      yield* play.expect(free).toHaveAttribute("aria-expanded", "false");
      yield* play.expect(receipts).toHaveAttribute("aria-expanded", "true");
    }),
  );

  it.effect("opens the question the address links to", () =>
    Effect.gen(function* linked() {
      const play = yield* HtmlPlay.make(Faq, {});

      yield* play.mounted(ReadLinkedQuestion, Option.some("receipts"));
      yield* play.expect(receipts).toHaveAttribute("aria-expanded", "true");
    }),
  );

  it.effect("filters by category and words, and starts over", () =>
    Effect.gen(function* filters() {
      const play = yield* HtmlPlay.make(Faq, {});

      yield* play.click(role("button", { name: /^Agents/u }));
      yield* play.expect(free).toBeAbsent();
      yield* play.expect(receipts).toExist();
      yield* play.type(search, "zebra");
      yield* play.expect(role("status")).toHaveText("Nothing for “zebra” in Agents");
      yield* play.click("Clear search");
      yield* play.expect(search).toHaveValue("");
      yield* play.expect(free).toExist();
    }),
  );

  it.effect("says a link was copied, for a moment", () =>
    Effect.gen(function* copies() {
      const play = yield* HtmlPlay.make(Faq, {});
      const before = role("button", { name: "Copy link to “Is reeve really free?”" });
      const after = role("button", { name: "Link copied" });

      yield* play.click(before);
      yield* play.expect(after).toExist();
      yield* TestClock.adjust("2 seconds");
      yield* play.expect(after).toBeAbsent();
      yield* play.expect(before).toExist();
    }),
  );
});
