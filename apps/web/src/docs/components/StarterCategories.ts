import type { CategoryGroup } from "@reeve/contract";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Checkbox } from "@reeve/ui/checkbox";
import { Label } from "@reeve/ui/field";
import { ofBook } from "#api/book-data";
import { whenDone } from "#api/operation";
import { ListCategories } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { AddCategories } from "../services/AddCategories.ts";
import { offeredCategories, pickedCategories, StarterPickSchema } from "../starter-categories.ts";
import { LivePart } from "./live-part.ts";

const StarterCategoriesMessage = UiSchema.TaggedEnum({
  Toggled: { name: Schema.String, ticked: Schema.Boolean },
  Submitted: { picks: Schema.Array(StarterPickSchema) },
  SucceededAdd: {},
});

const StarterCategoriesDefinition = Html.component({
  name: "StarterCategories",
  model: Schema.Struct({ ticked: Schema.Array(Schema.String) }),
  message: StarterCategoriesMessage,
  reads: { book: OpenBook },
  queries: { groups: { query: ListCategories, args: ofBook } },
});

const offer = StarterCategoriesDefinition.fragment(
  (h, groups: readonly CategoryGroup[], ticked: readonly string[]) => {
    const offered = offeredCategories(groups);
    const picks = pickedCategories(offered, ticked);
    const count = picks.reduce((sum, { names }) => sum + names.length, 0);
    return offered.length === 0
      ? h.p.class("text-muted-foreground").children("Your book has all of these already.")
      : h.form
          .class("grid grid-cols-[minmax(0,1fr)] gap-5")
          .attr("aria-label", "Add categories")
          .on("submit", StarterCategoriesMessage.Submitted({ picks }))
          .children(
            h.div.class("grid gap-5 @lg:grid-cols-3").children(
              offered.map(({ group, names }) =>
                h.fieldset
                  .key(group)
                  .class("grid content-start gap-2.5")
                  .children(
                    h.legend.class("mb-2.5 text-xs text-muted-foreground").children(group),
                    names.map((name) =>
                      Label(h, "font-normal")
                        .key(name)
                        .children(
                          Checkbox(h, {
                            key: `starter-${name}`,
                            checked: ticked.includes(name),
                            onToggle: (next) =>
                              StarterCategoriesMessage.Toggled({ name, ticked: next }),
                          }),
                          name,
                        ),
                    ),
                  ),
              ),
            ),
            h.div.children(
              Button(h, {
                type: "submit",
                disabled: count === 0,
                loading: h.isRunning(AddCategories),
              }).children(count === 0 ? "Add categories" : `Add ${count} to your book`),
            ),
          );
  },
);

const StarterCategoriesNoDeps = StarterCategoriesDefinition.make({
  init: () => ({ ticked: [] }),
  update: {
    Toggled: ($, { name, ticked }) =>
      $.evolve({
        ticked: (names) => (ticked ? [...names, name] : names.filter((each) => each !== name)),
      }),
    Submitted: ($, { picks }) =>
      picks.length === 0
        ? $.model
        : $.run(
            AddCategories.make({ book: $.reads.book.id, picks }).pipe(
              Command.map(whenDone(() => StarterCategoriesMessage.SucceededAdd())),
            ),
          ),
    SucceededAdd: ($) => $.set({ ticked: [] }),
  },
  view: (h, { ticked }) =>
    LivePart(h, {
      title: "Common categories",
      book: h.reads.book.settings.name,
      children: QueryBody(h, h.queries.groups, (groups) => offer(h, groups, ticked)),
    }),
});

export const StarterCategories = StarterCategoriesNoDeps.pipe(
  Component.provide(AddCategories.layer),
);
