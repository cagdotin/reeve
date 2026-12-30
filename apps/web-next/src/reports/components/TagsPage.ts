import { Tag } from "@reeve/contract/catalog";
import { Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui-next/badge";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Plus, Search, Sparkles, Trash2 } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { TableEmpty } from "#components/table";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import { ListTags } from "../queries/ListTags.ts";
import { CreateTag } from "../services/CreateTag.ts";
import { DeleteTags } from "../services/DeleteTags.ts";
import { DiscoverTags } from "../services/DiscoverTags.ts";
import { UpdateTag } from "../services/UpdateTag.ts";
import { matchingTags } from "../tags.ts";
import { ReportSelector } from "./ReportSelector.ts";
import { TagChip, TagDialog } from "./TagDialog.ts";

const TagsMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  ToggledTag: { id: Schema.String },
  ClickedTag: { tag: Tag },
  ClickedNew: {},
  ClosedDialog: {},
  ClickedDiscover: {},
  ClickedDelete: {},
  SucceededDelete: {},
  FailedWrite: FailureSchema.fields,
});

const failed = (problem: { readonly message: string }) =>
  TagsMessage.FailedWrite(describeFailure(problem));

export const TagsPageNoDeps = Html.component({
  name: "TagsPage",
  props: Schema.Struct({ route: AppRoute.subset(["ReportTags"]) }),
  model: Schema.Struct({
    query: Schema.String,
    chosen: Schema.Array(Schema.String),
    editing: Schema.Boolean,
    tag: Schema.NullOr(Tag),
  }),
  message: TagsMessage,
  reads: { book: OpenBook },
  queries: {
    tags: { query: ListTags, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
}).make({
  init: () => ({ query: "", chosen: [], editing: false, tag: null }),
  update: {
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ToggledTag: ($, { id }) =>
      $.evolve({
        chosen: (ids) => (ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]),
      }),
    ClickedTag: ($, { tag }) => $.set({ ...$.model, editing: true, tag }),
    ClickedNew: ($) => $.set({ ...$.model, editing: true, tag: null }),
    ClosedDialog: ($) => $.evolve({ editing: false }),
    ClickedDiscover: ($) =>
      $.run(
        DiscoverTags.make({ params: { book: $.reads.book.id } }).pipe(
          Command.match({ onSuccess: () => Component.noop, onFailure: failed }),
        ),
      ),
    ClickedDelete: ($) =>
      $.run(
        DeleteTags.make(writeTo($.reads.book, { ids: $.model.chosen })).pipe(
          Command.match({
            onSuccess: () => TagsMessage.SucceededDelete(),
            onFailure: failed,
          }),
        ),
      ),
    SucceededDelete: ($) => $.evolve({ chosen: [] }),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { chosen, editing, query, tag: edited }) => {
    const { tags } = h.queries;
    const waiting = !isLoaded(tags);

    const row = (tag: Tag) =>
      h.div
        .key(tag.id)
        .class(
          cn(
            "flex h-10 items-center gap-3 border-b px-3 text-[13px] hover:bg-row-hover",
            tag.hidden && "opacity-60",
          ),
        )
        .children(
          Checkbox(h, {
            key: tag.id,
            label: `Select #${tag.tag}`,
            checked: chosen.includes(tag.id),
            onToggle: () => TagsMessage.ToggledTag({ id: tag.id }),
          }),
          h.button
            .class("flex w-48 cursor-pointer items-center gap-2 text-left")
            .attr("type", "button")
            .on("click", TagsMessage.ClickedTag({ tag }))
            .children(
              TagChip(h, { name: tag.tag, color: tag.color }),
              tag.hidden ? Badge(h, { variant: "outline" }).children("Hidden") : null,
            ),
          h.span.class("min-w-0 flex-1 truncate text-muted-foreground").children(tag.description),
          h.span.class("w-24 text-right tabular-nums").children(String(tag.count)),
        );

    return Page(h, {
      title: "Tags",
      context: ReportSelector(h, { props: { name: "Tags", route: h.props.route } }),
      actions: h.div.class("contents").children(
        Button(h, {
          variant: "ghost",
          disabled: waiting,
          loading: h.isRunning(DiscoverTags),
        })
          .on("click", TagsMessage.ClickedDiscover())
          .children(Icon(h, Sparkles), "Find tags in notes"),
        Button(h, { variant: "ghost", disabled: waiting })
          .on("click", TagsMessage.ClickedNew())
          .children(Icon(h, Plus), "New tag"),
      ),
      children: [
        h.div.class("flex h-11 items-center gap-2 border-b px-3").children(
          Icon(h, Search, "size-4 text-muted-foreground"),
          TextInput(h, {
            type: "search",
            label: "Filter tags",
            placeholder: "Filter tags",
            class: "max-w-64",
            value: query,
            onUpdate: (text) => TagsMessage.UpdatedQuery({ query: text }),
          }),
          chosen.length === 0
            ? null
            : Button(h, { variant: "destructive-outline", class: "ms-auto" })
                .on("click", TagsMessage.ClickedDelete())
                .children(Icon(h, Trash2), `Delete ${chosen.length}`),
        ),
        h.div
          .class(
            "sticky top-(--sticky-top) z-20 flex h-8 items-center gap-3 border-b bg-background px-3 text-xs text-muted-foreground",
          )
          .children(
            h.span.class("w-5"),
            h.span.class("w-48").children("Tag"),
            h.span.class("min-w-0 flex-1").children("Description"),
            h.span.class("w-24 text-right").children("Transactions"),
          ),
        QueryBody(h, tags, (all) => {
          const shown = matchingTags(all, query);

          return shown.length === 0
            ? TableEmpty(
                h,
                "Tags are #words in transaction notes. Find the ones your notes use, or add one.",
              )
            : h.div.children(shown.map(row));
        }),
        TagDialog(h, {
          props: { open: editing, tag: edited },
          onEmit: { Closed: () => TagsMessage.ClosedDialog() },
        }),
      ],
    });
  },
});

export const TagsPage = TagsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      CreateTag.layer,
      DeleteTags.layer,
      DiscoverTags.layer,
      ListTags.layer,
      UpdateTag.layer,
    ),
  ),
);
