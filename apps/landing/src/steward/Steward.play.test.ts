import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { Steward } from "#steward/Steward";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });

const message = role("textbox", { name: "Message" });

const title = (name: string) => role("heading", { name });

layer(TestHost.layer(), { buildPerTest: true })("Steward", (it) => {
  it.effect("thinks, writes and offers the reply's actions", () =>
    Effect.gen(function* asks() {
      const play = yield* HtmlPlay.make(Steward, {});

      yield* play.click(button("New chat"));
      yield* play.expect(button("Send message")).toBeDisabled();
      yield* play.type(message, "Where is my money?");
      yield* play.keydown(message, "Enter", { shift: true });
      yield* play.expectIgnored();
      yield* play.expect(title("New chat")).toExist();
      yield* play.keydown(message, "Enter");
      yield* play.expect(title("Where is my money")).toExist();
      yield* play.expect(message).toHaveValue("");
      yield* play.expect(Locator.text("Thinking")).toExist();
      yield* play.expect(button("Good reply")).toBeAbsent();
      yield* TestClock.adjust("10 seconds");
      yield* play.expect(button("Stop replying")).toBeAbsent();
      yield* play.click(button("Good reply"));
      yield* play.expect(button("Good reply")).toHaveAttribute("aria-pressed", "true");
      yield* play.click(button("Regenerate reply"));
      yield* play.expect(Locator.text("Thinking")).toExist();
      yield* play.click(button("Stop replying"));
      yield* play.expect(Locator.text("Stopped.")).toExist();
    }),
  );

  it.effect("creates a project once, by name, and leaves it", () =>
    Effect.gen(function* projects() {
      const play = yield* HtmlPlay.make(Steward, {});
      const name = role("textbox", { name: "New project" });

      yield* play.click(button("Projects"));
      yield* play.click(button("New project"));
      yield* play.type(name, "Holiday");
      yield* play.keydown(name, "Escape");
      yield* play.expect(Locator.text("0 projects · 0 chats")).toExist();
      yield* play.click(button("New project"));
      yield* play.type(name, "Holiday");
      yield* play.submit(name);
      yield* play.expect(message).toHaveAttribute("placeholder", "Ask about Holiday…");
      yield* play.click(button("Leave Holiday"));
      yield* play.expect(message).toHaveAttribute("placeholder", "Ask Steward anything…");
    }),
  );

  it.effect("finds a chat, and says when there is none", () =>
    Effect.gen(function* searches() {
      const play = yield* HtmlPlay.make(Steward, {});
      const search = role("searchbox", { name: "Search chats" });

      yield* play.type(search, "zebra");
      yield* play.expect(Locator.text("No chats match “zebra”.")).toExist();
      yield* play.type(search, "dec");
      yield* play.click(button("Budget December"));
      yield* play.expect(title("Budget December")).toExist();
    }),
  );
});
