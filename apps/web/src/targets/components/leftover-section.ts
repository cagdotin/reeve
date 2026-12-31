import type { Category, CategoryGroup } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Disclosure } from "@reeve/ui/disclosure";
import { LabeledField } from "@reeve/ui/field";
import { Icon } from "@reeve/ui/icon";
import { Plus, Trash2 } from "@reeve/ui/icons";
import { ChoiceSelect } from "@reeve/ui/select";
import { surfaceClass } from "@reeve/ui/surface";
import { CategorySelect } from "#categories/components/CategorySelect";
import { withChoice, withoutPool, withPool } from "../draft.ts";
import type { LeftoverForm, PoolRule } from "../draft.ts";
import { fieldsAt, Switched } from "./controls.ts";
import type { FieldsAt } from "./controls.ts";

interface LeftoverSectionOptions<M> {
  readonly form: LeftoverForm;
  readonly category: Category;
  readonly groups: readonly CategoryGroup[];
  readonly onChange: (form: LeftoverForm) => M;
  readonly onAddPool: M;
}

type Helper<M> = Html.H<M> & { readonly id: (name: string) => string };

const POOL_KINDS = [
  { value: "pool-receive", label: "Takes money from" },
  { value: "pool-cover", label: "Has overspending covered by" },
] as const;

const poolField = <M>(
  at: FieldsAt<M>,
  value: string,
  onChange: (pool: string) => M,
  hint?: string,
) => at.name("Pool name", value, onChange, { placeholder: "e.g. Bills", hint });

const isNamesake = (rule: PoolRule, category: Category) =>
  rule.pool.trim().toLowerCase() === category.name.trim().toLowerCase();

const poolRule = <M>(
  h: Html.H<M>,
  rule: PoolRule,
  { category, form, onChange }: LeftoverSectionOptions<M>,
) =>
  h.div
    .key(rule.key)
    .class(surfaceClass("inset", "grid items-end gap-2 p-2.5 sm:grid-cols-[1fr_1fr_auto]"))
    .children(
      h.div.class("grid gap-2").children(
        h.span.class("text-sm font-medium").children("This category"),
        ChoiceSelect(h, {
          key: `kind:${rule.key}`,
          label: "What this category does with the pool",
          items: POOL_KINDS,
          value: rule.kind,
          onPick: (value) =>
            onChange(
              withPool(form, rule.key, {
                kind: value === "pool-cover" ? "pool-cover" : "pool-receive",
                weight: 1,
              }),
            ),
        }),
      ),
      poolField(
        fieldsAt(h, rule.key),
        rule.pool,
        (pool) => onChange(withPool(form, rule.key, { pool })),
        isNamesake(rule, category)
          ? "Categories that send their leftovers here put them in this pool."
          : undefined,
      ),
      Button(h, { size: "icon", variant: "ghost" })
        .attr("aria-label", "Remove pool rule")
        .on("click", onChange(withoutPool(form, rule.key)))
        .children(Icon(h, Trash2)),
    );

const choiceCards = <M>(h: Helper<M>, at: FieldsAt<M>, options: LeftoverSectionOptions<M>) => {
  const { category, form, groups, onChange } = options;
  const { choice } = form;
  return at.cards(
    "Leftover money",
    choice.kind,
    [
      { value: "keep", label: "Stays in this category" },
      { value: "give-back", label: "Goes back to To Budget" },
      {
        value: "send",
        label: "Moves to another category",
        content:
          choice.kind === "send"
            ? LabeledField(h, "Send it to", () =>
                CategorySelect(h, {
                  key: "send-to",
                  label: "Send it to",
                  groups,
                  exclude: category.id,
                  value: choice.to,
                  onPick: (to) => onChange({ ...form, choice: { kind: "send", to } }),
                }),
              )
            : null,
      },
      {
        value: "pool-give",
        label: "Goes into a shared pool",
        content:
          choice.kind === "pool-give"
            ? poolField(at, choice.pool, (pool) =>
                onChange({ ...form, choice: { kind: "pool-give", pool } }),
              )
            : null,
      },
    ],
    (kind) => onChange(withChoice(form, kind)),
  );
};

export const LeftoverSection = <M>(h: Helper<M>, options: LeftoverSectionOptions<M>) => {
  const { category, form, onAddPool, onChange } = options;
  const at = fieldsAt(h, "leftovers");
  return h.section
    .key("leftovers")
    .class("grid gap-3 border-t pt-4")
    .attr("aria-label", "At the end of the month")
    .children(
      h.div
        .class("grid gap-0.5")
        .children(
          h.h3.class("text-sm font-medium").children("At the end of the month"),
          h.p
            .class("text-xs text-muted-foreground")
            .children(
              `What happens to money left in ${category.name} when you run end-of-month cleanup.`,
            ),
        ),
      choiceCards(h, at, options),
      Switched(h, {
        label: "Collect money other categories give back",
        description:
          "After cleanup, what is back in To Budget is shared out among the categories that collect it.",
        checked: form.collect !== null,
        onChange: (on) => onChange({ ...form, collect: on ? 1 : null }),
      }),
      form.collect === null
        ? null
        : at.count("Share", form.collect, (collect) => onChange({ ...form, collect }), {
            description: "A bigger share gets more of it.",
          }),
      Disclosure(h, {
        key: "pools",
        label: `Shared pools (${form.pools.length})`,
        startsOpen: form.pools.length > 0,
        children: [
          h.div.class("grid gap-2 pt-3").children(
            h.p
              .class("text-xs text-muted-foreground")
              .children(
                "A pool is a name that several categories share: some put their leftovers in, others take from it or have their overspending covered by it.",
              ),
            form.pools.map((rule) => poolRule(h, rule, options)),
            Button(h, { variant: "ghost", class: "justify-self-start" })
              .on("click", onAddPool)
              .children(Icon(h, Plus), "Add a pool rule"),
          ),
        ],
      }),
    );
};
