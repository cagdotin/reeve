import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import type { Html } from "effect/ui/html";
import { Check, X } from "lucide";
import { Section, Titles } from "#page/heading";

type Answer = boolean | string;

type Row = readonly [label: string, reeve: Answer, ynab: Answer, actual: Answer];

const GROUPS: readonly { readonly name: string; readonly rows: readonly Row[] }[] = [
  {
    name: "Budgeting",
    rows: [
      ["Envelope budgeting", true, true, true],
      ["Tracking budgets", true, false, true],
      ["Budget targets", true, true, true],
      ["Categories inside categories", "3 levels", false, false],
      ["Dashboards you arrange", true, false, true],
      ["Double-entry ledger", true, false, false],
    ],
  },
  {
    name: "AI and automation",
    rows: [
      ["Built-in agent", "Steward", false, false],
      ["MCP for Claude and others", true, false, false],
      ["Command-line tool", true, false, true],
      ["API", true, true, true],
    ],
  },
  {
    name: "Your money",
    rows: [
      ["Books stay on your computer", true, false, true],
      ["No account to create", true, false, true],
      ["Bank sync", "Europe", "US, CA, UK, EU", "Through a server"],
      ["Native phone apps", false, true, false],
      ["Price", "Free", "$109 a year", "Free"],
    ],
  },
];

const RIVALS = [
  {
    id: "ynab",
    name: "YNAB",
    onPhone: "max-sm:group-has-[#compare-actual:checked]/compare:hidden",
  },
  {
    id: "actual",
    name: "Actual",
    onPhone: "max-sm:group-has-[#compare-ynab:checked]/compare:hidden",
  },
] as const;

const Verdict = <M>(h: Html.H<M>, answer: Answer, ours: boolean, delay = 0) => {
  if (answer === true) {
    return h.span
      .class(
        cn(
          "inline-flex size-5 items-center justify-center rounded-full waiting:opacity-0 shown:animate-pop",
          ours ? "bg-primary text-primary-foreground" : "bg-foreground/8 text-foreground/70",
        ),
      )
      .attr("data-reveal", "0.5")
      .style({ "--delay": `${delay}ms` })
      .children(
        Icon(h, Check, "size-3").attr("stroke-width", "3"),
        h.span.class("sr-only").children("Yes"),
      );
  }

  if (answer === false) {
    return h.span
      .class("inline-flex size-5 items-center justify-center text-muted-foreground/50")
      .children(
        Icon(h, X, "size-3.5").attr("stroke-width", "2.5"),
        h.span.class("sr-only").children("No"),
      );
  }

  return h.span
    .class(
      "text-balance text-xs leading-snug",
      ours ? "font-medium text-foreground" : "text-muted-foreground",
    )
    .children(answer);
};

const RivalChoice = <M>(h: Html.H<M>) =>
  h.div.class("mt-8 flex items-center justify-center gap-2 sm:hidden").children(
    h.span.class("text-muted-foreground text-xs").children("Compare with"),
    h.div
      .class(
        "pill-track relative flex rounded-full border bg-muted p-0.5 [--pill:var(--background)] dark:[--pill:var(--input)]",
      )
      .attrs({ role: "radiogroup", "aria-label": "Compare with" })
      .children(
        RIVALS.map(({ id, name }, index) =>
          h.label
            .key(id)
            .class(
              "has-checked:pill-picked flex h-8 cursor-pointer items-center rounded-full px-3 font-medium text-muted-foreground text-xs transition-colors duration-150 has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring",
            )
            .children(
              h.input.class("sr-only").attrs({
                id: `compare-${id}`,
                type: "radio",
                name: "compare",
                autocomplete: "off",
                checked: index === 0 ? "" : undefined,
              }),
              name,
            ),
        ),
        h.span.class("pill shadow-xs/5"),
      ),
  );

const Header = <M>(h: Html.H<M>) => {
  const cell = h.div.attr("role", "columnheader");
  const name = h.span.class("text-balance font-medium text-sm leading-tight");

  const product =
    "sticky top-0 z-20 flex flex-col items-center justify-end px-2 pt-5 pb-4 text-center backdrop-blur-md";

  return h.div
    .class("contents")
    .attr("role", "row")
    .children(
      cell
        .class("sticky top-0 z-20 flex items-end bg-background/95 pb-4 backdrop-blur-md")
        .children(h.span.class("text-muted-foreground text-xs").children("Features")),
      cell
        .class(product, "mx-px mt-px rounded-t-[calc(var(--radius-2xl)-1px)] bg-card/90")
        .children(name.children("reeve")),
      RIVALS.map((rival) =>
        cell
          .key(rival.id)
          .class(product, "bg-background/95", rival.onPhone)
          .children(name.class("text-muted-foreground").children(rival.name)),
      ),
    );
};

const Line = <M>(h: Html.H<M>, [label, reeve, ynab, actual]: Row, index: number) => {
  const cell = h.div
    .class("flex min-h-12 items-center justify-center border-t px-2 py-3 text-center")
    .attr("role", "cell");

  const answers = { ynab, actual };

  return h.div
    .key(label)
    .class("contents")
    .attr("role", "row")
    .children(
      h.div
        .class("flex min-h-12 items-center border-t py-3 pe-3 text-pretty text-sm leading-snug")
        .attr("role", "rowheader")
        .children(label),
      cell.class("mx-px border-foreground/6").children(Verdict(h, reeve, true, index * 30)),
      RIVALS.map(({ id, onPhone }) =>
        cell
          .key(id)
          .class(onPhone)
          .children(Verdict(h, answers[id], false)),
      ),
    );
};

const Group = <M>(h: Html.H<M>, { name, rows }: (typeof GROUPS)[number], first: boolean) => [
  h.div
    .key(name)
    .class("contents")
    .attr("role", "row")
    .children(
      h.div
        .class(
          "col-span-full pb-2 font-medium text-[0.6875rem] text-muted-foreground uppercase tracking-wider",
          first ? "pt-2" : "pt-7",
        )
        .attr("role", "rowheader")
        .children(name),
    ),
  ...rows.map((row, index) => Line(h, row, index)),
];

const OUR_COLUMN = "pointer-events-none absolute inset-0 col-start-2 col-end-3 rounded-2xl";

export const Compare = <M>(h: Html.H<M>) =>
  Section(h, "group/compare").children(
    h.header
      .class("mx-auto flex max-w-xl flex-col items-center text-center")
      .children(
        Titles(h, "Compare", "Why switch to reeve"),
        h.p
          .class("mt-3 text-balance text-muted-foreground text-sm leading-relaxed sm:text-base")
          .children(
            "The envelope method you know, on a double-entry ledger, with agents built in. No subscription and no server.",
          ),
      ),
    RivalChoice(h),
    h.div
      .class(
        "relative isolate mt-6 grid grid-cols-[minmax(0,1fr)_repeat(2,6rem)] sm:mt-12 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]",
      )
      .attrs({ role: "table", "aria-label": "Why switch to reeve" })
      .children(
        h.div.class(OUR_COLUMN, "-z-1 bg-card").attr("aria-hidden", "true"),
        h.div
          .class(
            OUR_COLUMN,
            "z-30 border shadow-lg/5 ring-1 ring-foreground/2 dark:shadow-black/30",
          )
          .attr("aria-hidden", "true"),
        Header(h),
        GROUPS.flatMap((group, index) => Group(h, group, index === 0)),
      ),
    h.p
      .class(
        "mt-6 text-balance text-center text-muted-foreground text-xs waiting:opacity-0 shown:animate-rise",
      )
      .attr("data-reveal", "0")
      .style({ "--rise": "0px" })
      .children("Compared with Actual Budget's source as of November 2026."),
  );
