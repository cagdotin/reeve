import type { Book } from "@reeve/contract";
import type { Rule } from "@reeve/contract/catalog";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { money } from "#books/format";
import { PaneSection } from "#pane/form";
import type { Names } from "../model.ts";
import { ruleSentence } from "../sentence.ts";

export interface RulesSectionOptions<M, C> {
  readonly note: string;
  readonly onAdd: M;
  readonly children: C;
}

export const RulesSection = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { children, note, onAdd }: RulesSectionOptions<M, C>,
) =>
  PaneSection(h, {
    title: "Rules",
    action: Button(h, { variant: "outline" })
      .on("click", onAdd)
      .children(Icon(h, Plus), "Add a rule"),
    children: [...children, h.p.class("text-xs text-muted-foreground").children(note)],
  });

export const NoRules = <M>(h: Html.H<M>, text: string) =>
  h.p.class("text-sm text-muted-foreground").children(text);

export interface RuleLinkOptions<M> {
  readonly book: Book;
  readonly rule: Rule;
  readonly names: Names;
  readonly onOpen: M;
}

export const RuleLink = <M>(h: Html.H<M>, { book, names, onOpen, rule }: RuleLinkOptions<M>) =>
  h.li
    .key(rule.id)
    .class("grid gap-1")
    .children(
      h.button
        .class("text-start text-sm underline-offset-2 hover:underline focus-visible:underline")
        .attr("type", "button")
        .on("click", onOpen)
        .children(ruleSentence(rule, names, (amount) => money(book, amount))),
    );
