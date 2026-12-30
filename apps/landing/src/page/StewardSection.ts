import { Icon } from "@reeve/ui-next/icon";
import type { Html } from "effect/ui/html";
import { Bot, Receipt, RotateCcw, Terminal } from "lucide";
import { Section, Titles } from "#page/heading";
import { IslandSlot } from "#page/island-slot";

const POINTS = [
  {
    icon: Bot,
    title: "Bring your own agent",
    text: "Claude, ChatGPT, Grok or a bot of your own connect over MCP or the reeve CLI, with the same powers as the app.",
  },
  {
    icon: Receipt,
    title: "Send it a receipt",
    text: "Forward a photo or a screenshot. Your agent reads it and records the purchase, split across categories.",
  },
  {
    icon: RotateCcw,
    title: "Every change can be undone",
    text: "Whatever an agent writes is one step in the history. One click puts it back.",
  },
];

export const StewardSection = <M>(h: Html.H<M>) =>
  Section(h, "scroll-mt-24")
    .id("steward")
    .children(
      h.header
        .class("grid gap-6 md:grid-cols-2 md:items-end")
        .children(
          h.div(Titles(h, "AI-native", "An accountant that lives in your books.")),
          h.p
            .class("max-w-lg text-pretty text-lg text-muted-foreground md:justify-self-end")
            .children(
              "Ask the Steward what you spent, have it budget next month, or hand it a receipt. It works on the same ledger you see, and tells you exactly what it changed.",
            ),
        ),
      IslandSlot(h, "steward", "mt-12"),
      h.div.class("mt-6 grid gap-3 md:grid-cols-3").children(
        POINTS.map(({ icon, text, title }) =>
          h.div
            .key(title)
            .class("rounded-3xl border bg-card p-6")
            .children(
              Icon(h, icon, "size-5 text-muted-foreground"),
              h.h3.class("mt-4 font-semibold text-lg tracking-tight").children(title),
              h.p
                .class("mt-1 text-pretty text-muted-foreground text-sm leading-relaxed")
                .children(text),
            ),
        ),
      ),
      h.div
        .class(
          "mt-3 flex items-center gap-3 overflow-x-auto rounded-2xl bg-muted px-5 py-4 font-mono text-sm",
        )
        .children(
          Icon(h, Terminal, "size-4 shrink-0 text-muted-foreground"),
          h.span
            .class("whitespace-nowrap")
            .children(
              h.span.class("text-muted-foreground").children("$"),
              " reeve budget show",
              h.span
                .class("ms-6 text-muted-foreground")
                .children("2026-11 To Budget 0.00 (income 3,450.00, budgeted 3,450.00, held 0.00)"),
            ),
        ),
    );
