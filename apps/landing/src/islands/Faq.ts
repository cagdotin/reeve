import { Button, ButtonLink } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { Effect, Option, Schema } from "effect";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Accordion, AccordionItem } from "effect/ui/kit";
import { Plus, Search, X } from "lucide";
import { copyAnchor, CopyButton } from "#islands/CopyButton";
import { Highlighted } from "#islands/highlight";
import { ALL, CATEGORIES, matching, QUESTIONS } from "#islands/questions";
import type { Question } from "#islands/questions";
import { REPO } from "#links";
import { Glide } from "#motion/glide";
import { Titles } from "#page/heading";

const FaqMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  ClearedQuery: {},
  PickedCategory: { category: Schema.String },
  ClearedFilters: {},
  ToggledQuestions: { open: Schema.Array(Schema.String) },
});

const PREFIX = "faq-";

export const ReadLinkedQuestion = Mount.make("ReadLinkedQuestion", {}, () =>
  Effect.sync(() =>
    Option.fromUndefinedOr(
      QUESTIONS.find(({ id }) => globalThis.location.hash === `#${PREFIX}${id}`)?.id,
    ),
  ),
);

const FaqDefinition = Html.component({
  name: "Faq",
  model: Schema.Struct({
    query: Schema.String,
    category: Schema.String,
    open: Schema.Array(Schema.String),
  }),
  message: FaqMessage,
});

const MARK =
  "rounded-[calc(var(--radius)*0.3)] bg-warning/25 px-px text-foreground [box-decoration-break:clone]";

const SearchField = FaqDefinition.fragment((h, query: string) => {
  const id = h.id("search");

  return h.div.class("relative mt-7").children(
    h.label.class("sr-only").attr("for", id).children("Search questions"),
    Icon(
      h,
      Search,
      "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground",
    ),
    h.input
      .id(id)
      .class(
        "h-10 w-full rounded-lg border bg-background ps-9 pe-9 text-base shadow-xs/5 outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 sm:h-9 sm:text-sm dark:bg-input/32 [&::-webkit-search-cancel-button]:appearance-none",
      )
      .attrs({ type: "search", placeholder: "Search questions" })
      .value(query)
      .on("input", ({ value }) => FaqMessage.UpdatedQuery({ query: value }))
      .on("keydown", ({ key }) => (key === "Escape" ? FaqMessage.ClearedQuery() : undefined)),
    query === ""
      ? null
      : h.button
          .class(
            "absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          )
          .attrs({ type: "button", "aria-label": "Clear search" })
          .on("click", FaqMessage.ClearedQuery())
          .children(Icon(h, X, "size-3.5")),
  );
});

const CategoryChoice = FaqDefinition.fragment(
  (h, { category, query }: { readonly category: string; readonly query: string }) =>
    h.div
      .class(
        "pill-track relative -mx-4 mt-4 flex gap-1 overflow-x-auto px-4 [--pill:var(--accent)] [scrollbar-width:none] lg:mx-0 lg:mt-5 lg:flex-col lg:overflow-visible lg:px-0",
      )
      .attrs({ role: "group", "aria-label": "Categories" })
      .children(
        [ALL, ...CATEGORIES].map((name) => {
          const picked = name === category;
          const { length } = matching(name, query);

          return h.button
            .key(name)
            .class(
              cn(
                "flex h-8 shrink-0 cursor-pointer items-center justify-between gap-3 rounded-full px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring lg:h-9 lg:rounded-lg",
                picked
                  ? "pill-picked text-foreground"
                  : "text-muted-foreground hover:text-foreground",
                length === 0 && !picked && "opacity-50",
              ),
            )
            .attrs({ type: "button", "aria-pressed": `${picked}` })
            .on("click", FaqMessage.PickedCategory({ category: name }))
            .children(
              h.span.class("font-medium").children(name),
              h.span
                .class("font-mono text-muted-foreground text-xs tabular-nums")
                .children(String(length)),
            );
        }),
        h.span.key("pill").class("pill lg:rounded-lg"),
      ),
);

const Contact = FaqDefinition.fragment((h) =>
  h.div.class("mt-8 hidden rounded-2xl border bg-card p-5 shadow-xs/5 lg:block").children(
    h.p.class("font-medium text-sm").children("Something else?"),
    h.p
      .class("mt-1 text-muted-foreground text-sm leading-relaxed")
      .children("Open an issue or a discussion on GitHub."),
    ButtonLink(h, REPO, {
      variant: "outline",
      class: "mt-4 transition-[box-shadow,scale] duration-150 ease-out active:scale-[0.97]",
    }).children("Open GitHub"),
  ),
);

const Entry = FaqDefinition.fragment(
  (
    h,
    {
      item,
      open,
      query,
    }: { readonly item: Question; readonly open: boolean; readonly query: string },
  ) => {
    const source = copyAnchor({ id: `${PREFIX}${item.id}` });

    return AccordionItem(h, {
      key: item.id,
      props: { value: item.id },
      view: (entry) =>
        entry.root(h.div.class("group/item relative border-b")).children(
          h.div.class("flex items-start gap-2").children(
            entry
              .header(h.h3.class("flex flex-1"))
              .children(
                entry
                  .trigger(
                    h.button.class(
                      "group/trigger flex flex-1 cursor-pointer items-start gap-4 rounded-md py-5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    ),
                  )
                  .children(
                    h.span
                      .class("flex-1 text-pretty font-medium text-[0.9375rem] leading-snug")
                      .children(Highlighted(h, item.question, query, MARK)),
                    h.span
                      .class(
                        "flex size-6 shrink-0 items-center justify-center self-center rounded-full border bg-background text-muted-foreground transition-[rotate,background-color,color] duration-200 ease-out group-hover/trigger:text-foreground group-data-panel-open/trigger:rotate-45 group-data-panel-open/trigger:border-primary group-data-panel-open/trigger:bg-primary group-data-panel-open/trigger:text-primary-foreground",
                      )
                      .children(Icon(h, Plus, "size-3.5")),
                  ),
              ),
            CopyButton(h, {
              key: `gutter-${item.question}`,
              props: {
                look: "gutter",
                label: `Copy link to “${item.question}”`,
                copied: "Link copied",
                source,
              },
            }),
          ),
          entry
            .panel(
              h.div.class(
                "h-(--accordion-panel-height) overflow-hidden transition-[height,opacity] duration-250 ease-glide data-ending-style:h-0 data-starting-style:h-0 data-ending-style:opacity-0 data-starting-style:opacity-0",
              ),
            )
            ?.attr("role", open ? "region" : undefined)
            .children(
              h.div.class("pe-10 pb-5").children(
                h.p
                  .class("max-w-prose text-pretty text-muted-foreground text-sm leading-relaxed")
                  .children(Highlighted(h, item.answer, query, MARK)),
                h.div.class("mt-3").children(
                  CopyButton(h, {
                    key: `inline-${item.question}`,
                    props: { look: "inline", label: "Copy link", copied: "Link copied", source },
                  }),
                ),
              ),
            ),
        ),
    });
  },
);

const Nothing = FaqDefinition.fragment(
  (h, { category, query }: { readonly category: string; readonly query: string }) =>
    h.div
      .class(
        "flex animate-rise flex-col items-center rounded-2xl border border-dashed px-6 py-12 text-center",
      )
      .children(
        h.span
          .class(
            "flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground",
          )
          .children(Icon(h, Search, "size-4")),
        h.p
          .class("mt-4 font-medium text-sm")
          .attr("role", "status")
          .children(`Nothing for “${query.trim()}”${category === ALL ? "" : ` in ${category}`}`),
        h.p
          .class("mt-1 max-w-xs text-muted-foreground text-sm")
          .children(
            "Try a different word, or ask us directly. A human replies within a few hours.",
          ),
        h.div
          .class("mt-5 flex gap-2")
          .children(
            Button(h, { variant: "outline" })
              .on("click", FaqMessage.ClearedFilters())
              .children("Clear search"),
            ButtonLink(h, REPO).children("Open GitHub"),
          ),
      ),
);

export const Faq = FaqDefinition.make({
  init: () => ({ query: "", category: ALL, open: [] }),
  update: {
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ClearedQuery: ($) => $.evolve({ query: "" }),
    PickedCategory: ($, { category }) => $.evolve({ category }),
    ClearedFilters: ($) => $.evolve({ query: "", category: ALL }),
    ToggledQuestions: ($, { open }) => $.evolve({ open }),
  },
  view: (h, { category, open, query }) => {
    const shown = matching(category, query);

    return h.div
      .class("grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] lg:gap-16")
      .onMount(
        ReadLinkedQuestion().pipe(
          Mount.map(
            Option.match({
              onNone: () => Component.noop,
              onSome: (id) => FaqMessage.ToggledQuestions({ open: [id] }),
            }),
          ),
        ),
      )
      .children(
        h.div
          .class("min-w-0 lg:sticky lg:top-8 lg:self-start")
          .children(
            Titles(h, "FAQ", "Questions, answered"),
            h.p
              .class("mt-3 text-pretty text-muted-foreground text-sm leading-relaxed")
              .children("Everything about money, agents and where your data lives."),
            SearchField(h, query),
            CategoryChoice(h, { category, query }),
            Contact(h),
          ),
        h.div.class("min-w-0").children(
          Accordion(h, {
            props: { value: open, hiddenUntilFound: true },
            onEmit: { Toggled: ({ value }) => FaqMessage.ToggledQuestions({ open: value }) },
            view: (accordion) =>
              accordion
                .root(
                  h.div
                    .class(cn("relative", category !== ALL && "border-t"))
                    .onMount(Glide({ on: shown.map(({ id }) => id).join(",") })),
                )
                .children(
                  shown.map((item, index) =>
                    h.div
                      .key(item.id)
                      .id(`${PREFIX}${item.id}`)
                      .class("scroll-mt-24")
                      .attr("data-glide", item.id)
                      .children(
                        category === ALL && shown[index - 1]?.category !== item.category
                          ? h.p
                              .class(
                                "border-b pb-3 font-medium text-[0.6875rem] text-muted-foreground uppercase tracking-wider",
                                index > 0 && "pt-10",
                              )
                              .children(item.category)
                          : null,
                        Entry(h, { item, query, open: open.includes(item.id) }),
                      ),
                  ),
                ),
          }),
          shown.length === 0 ? Nothing(h, { category, query }) : null,
          h.p
            .class("mt-6 text-muted-foreground text-sm lg:hidden")
            .children(
              "Something else? ",
              h.a
                .class("font-medium text-foreground underline underline-offset-4")
                .attr("href", REPO)
                .children("Open GitHub"),
            ),
        ),
      );
  },
});
