import { CategoryGroup } from "@reeve/contract";
import { CategoryTargets, Schedule } from "@reeve/contract/catalog";
import {
  describeTarget,
  KIND_INFO,
  kindOf,
  monthName,
  TARGET_KINDS,
} from "@reeve/contract/targets";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Alert, AlertDescription } from "@reeve/ui-next/alert";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { BottomSheet, Dialog } from "@reeve/ui-next/dialog";
import { Disclosure } from "@reeve/ui-next/disclosure";
import { Icon } from "@reeve/ui-next/icon";
import { CircleCheck, Plus, Trash2, TriangleAlert } from "@reeve/ui-next/icons";
import { Spinner } from "@reeve/ui-next/spinner";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { Screen } from "#shell/components/Screen";
import { Notify, notifyFailure, ToastSchema } from "#toasts/services/Notify";
import {
  checkDraft,
  contextOf,
  draftOf,
  EntrySchema,
  LeftoverFormSchema,
  leftoverRules,
  newTarget,
  TargetDraftSchema,
  withNewPool,
} from "../draft.ts";
import type { DraftCheck, EditorContext, Entry, TargetDraft } from "../draft.ts";
import { TARGET_ICONS } from "../icons.ts";
import { previewLine } from "../preview-line.ts";
import { PreviewTargets } from "../queries/PreviewTargets.ts";
import { TargetRequestSchema } from "../request.ts";
import type { TargetRequest } from "../request.ts";
import { ApplyCategoryTemplates } from "../services/ApplyCategoryTemplates.ts";
import { SetCategoryTargets } from "../services/SetCategoryTargets.ts";
import { appliedToast } from "../toasts.ts";
import { Numbered } from "./controls.ts";
import { KindPicker } from "./kind-picker.ts";
import { LeftoverSection } from "./leftover-section.ts";
import { TargetFields } from "./target-fields.ts";

export const TargetEditorMessage = UiSchema.TaggedEnum({
  ChangedTarget: { entry: EntrySchema },
  RemovedTarget: { key: Schema.String },
  ClickedAdd: {},
  CancelledAdd: {},
  PickedKind: { kind: Schema.Literals(TARGET_KINDS) },
  ChangedLeftovers: { form: LeftoverFormSchema },
  AddedPool: {},
  ClickedSave: {},
  SucceededSave: { saved: CategoryTargets },
  ClickedApply: {},
  SucceededApply: { toast: ToastSchema },
  FailedWrite: FailureSchema.fields,
  Closed: {},
});

export const TargetEditorEvents = UiSchema.TaggedEnum({ Closed: {} });

const failed = (problem: { readonly message: string }) =>
  TargetEditorMessage.FailedWrite(describeFailure(problem));

const TargetEditorModel = Schema.Struct({
  draft: Schema.NullOr(TargetDraftSchema),
  added: Schema.Finite,
  picking: Schema.Boolean,
  done: Schema.NullOr(CategoryTargets),
});

const TargetEditorProps = Schema.Struct({
  open: Schema.Boolean,
  request: TargetRequestSchema,
  groups: Schema.Array(CategoryGroup),
  saved: Schema.NullOr(CategoryTargets),
  schedules: Schema.NullOr(Schema.Array(Schedule)),
});

interface Editing {
  readonly saved: CategoryTargets;
  readonly draft: TargetDraft;
  readonly context: EditorContext;
  readonly check: DraftCheck;
}

const editingOf = (
  { groups, request, saved, schedules }: typeof TargetEditorProps.Type,
  model: Pick<typeof TargetEditorModel.Type, "draft">,
): Editing | null => {
  if (saved === null || schedules === null) {
    return null;
  }

  const draft = model.draft ?? draftOf(saved);
  const context = contextOf({ groups, month: request.month, schedules });

  const check = checkDraft(
    draft.entries.map(({ target }) => target),
    context,
  );

  return { saved, draft, context, check };
};

const isReady = ({ check, draft }: Editing, envelope: boolean) =>
  check.isValid && (!envelope || leftoverRules(draft.leftovers) !== null);

const TargetEditorDefinition = Html.component({
  name: "TargetEditor",
  props: TargetEditorProps,
  model: TargetEditorModel,
  message: TargetEditorMessage,
  events: TargetEditorEvents,
  reads: { book: OpenBook, screen: Screen },
  queries: {
    preview: {
      query: PreviewTargets,
      debounce: "300 millis",
      args: ({ model, props, reads }) => {
        const editing = editingOf(props, model);
        const { category, month } = props.request;

        return editing === null ||
          editing.draft.entries.length === 0 ||
          !isReady(editing, reads.book.settings.budgetType === "envelope")
          ? undefined
          : {
              params: { book: reads.book.id, category: category.id },
              payload: { month, targets: editing.draft.entries.map(({ target }) => target) },
            };
      },
    },
  },
  restore: false,
});

type Message = typeof TargetEditorMessage.Type;

const problemText = (h: Html.H<Message>, key: string, text: string) =>
  h.p.key(key).class("text-sm text-destructive-foreground").children(text);

const priorityField = (h: Html.H<Message>, entry: Entry) => {
  const { key, target } = entry;

  return "priority" in target
    ? Disclosure(h, {
        key: `more:${key}`,
        label: "More options",
        children: [
          h.div.class("pt-3").children(
            Numbered(h, {
              scope: key,
              kind: "count",
              label: "Priority",
              min: 0,
              value: target.priority,
              description:
                "When there isn't enough money for every target, lower numbers get money first. 0 comes first.",
              onChange: (priority) =>
                TargetEditorMessage.ChangedTarget({
                  entry: { key, target: { ...target, priority } },
                }),
            }),
          ),
        ],
      })
    : null;
};

const targetCard = TargetEditorDefinition.fragment(
  (
    h,
    options: {
      readonly index: number;
      readonly entry: Entry;
      readonly problem: string | null;
      readonly amount: number | null;
      readonly context: EditorContext;
    },
  ) => {
    const { amount, context, entry, index, problem } = options;
    const { key, target } = entry;
    const { book } = h.reads;
    const kind = kindOf(target);

    const names = new Map(
      h.props.groups.flatMap(({ categories }) => categories.map(({ id, name }) => [id, name])),
    );

    return h.section
      .key(key)
      .class(
        cn(
          "grid gap-3 rounded-xl border bg-background p-3",
          problem !== null && "border-destructive/40",
        ),
      )
      .attr("aria-label", `Target ${index + 1}`)
      .children(
        h.header.class("flex items-start gap-3").children(
          h.span
            .class("flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted")
            .children(Icon(h, TARGET_ICONS[kind], "size-4")),
          h.div.class("grid min-w-0 flex-1 gap-0.5").children(
            h.span.class("text-xs text-muted-foreground").children(KIND_INFO[kind].label),
            h.span.class("text-sm font-medium").children(
              describeTarget(target, {
                money: (cents) => money(book, cents),
                categoryName: (id) => names.get(id),
              }),
            ),
          ),
          amount === null || kind === "goal"
            ? null
            : h.span
                .class("shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums")
                .children(money(book, amount)),
          Button(h, { size: "icon", variant: "ghost" })
            .attr("aria-label", `Remove target ${index + 1}`)
            .on("click", TargetEditorMessage.RemovedTarget({ key }))
            .children(Icon(h, Trash2)),
        ),
        h.div.class("contents").children(
          TargetFields(h, {
            scope: key,
            context,
            target,
            onChange: (next) => TargetEditorMessage.ChangedTarget({ entry: { key, target: next } }),
          }),
        ),
        problem === null ? null : problemText(h, "problem", problem),
        priorityField(h, entry),
      );
  },
);

const unreadable = (h: Html.H<Message>, lines: CategoryTargets["unreadable"]) =>
  Alert(h, { variant: "warning" })
    .key("unreadable")
    .children(
      Icon(h, TriangleAlert),
      AlertDescription(h).children(
        h.p(
          "Some lines in this category's notes could not be read, so they do nothing. Saving here leaves them in the notes as they are.",
        ),
        Disclosure(h, {
          key: "unreadable",
          label: "Show the lines",
          children: [
            h.ul
              .class("grid gap-1 pt-2 font-mono text-xs")
              .children(lines.map(({ line }) => h.li.key(line).children(line))),
          ],
        }),
      ),
    );

const savedLines = (h: Html.H<Message>, lines: readonly string[]) =>
  Disclosure(h, {
    key: "lines",
    label: "Advanced: how this is stored",
    children: [
      h.div
        .class("grid gap-1.5 pt-2")
        .children(
          h.p
            .class("text-xs text-muted-foreground")
            .children(
              "Targets are kept as lines in the category's notes, the way Actual writes them. They change only through this dialog.",
            ),
          h.pre
            .class("rounded-lg bg-muted/60 p-2.5 font-mono text-xs break-all whitespace-pre-wrap")
            .children(lines.join("\n")),
        ),
    ],
  });

const previewText = TargetEditorDefinition.fragment((h, ready: boolean) => {
  const { preview } = h.queries;
  const { book } = h.reads;
  const said = previewLine(ready, Option.getOrNull(AsyncResult.value(preview)));

  return h.p
    .key("preview")
    .class("flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground")
    .attr("aria-live", "polite")
    .children(
      ready && preview.waiting ? Spinner(h, "size-3.5") : null,
      said.kind === "text"
        ? h.span.children(said.text)
        : h.span.children(
            `In ${monthName(h.props.request.month)} this budgets `,
            h.span
              .class("font-medium text-foreground tabular-nums")
              .children(money(book, said.budgeted)),
            ".",
          ),
    );
});

const editorBody = TargetEditorDefinition.fragment(
  (h, editing: Editing, options: { readonly picking: boolean; readonly ready: boolean }) => {
    const { check, context, draft, saved } = editing;
    const { groups, request } = h.props;
    const { preview } = h.queries;
    const isFirst = draft.entries.length === 0;

    const amounts =
      AsyncResult.isSuccess(preview) && !preview.waiting ? preview.value.perTarget : [];

    return h.div.class("contents").children(
      saved.unreadable.length === 0 ? null : unreadable(h, saved.unreadable),
      draft.entries.map((entry, index) =>
        targetCard(h, {
          index,
          entry,
          context,
          problem: check.problems[index] ?? null,
          amount: amounts[index] ?? null,
        }),
      ),
      check.conflicts.map(({ kind, message }) => problemText(h, kind, message)),
      options.picking || isFirst
        ? KindPicker(h, {
            onPick: (kind) => TargetEditorMessage.PickedKind({ kind }),
            onCancel: isFirst ? null : TargetEditorMessage.CancelledAdd(),
          })
        : Button(h, { variant: "outline", class: "justify-self-start" })
            .on("click", TargetEditorMessage.ClickedAdd())
            .children(Icon(h, Plus), "Add another target"),
      isFirst ? null : previewText(h, options.ready),
      h.reads.book.settings.budgetType === "envelope"
        ? LeftoverSection(h, {
            form: draft.leftovers,
            category: request.category,
            groups,
            onChange: (form) => TargetEditorMessage.ChangedLeftovers({ form }),
            onAddPool: TargetEditorMessage.AddedPool(),
          })
        : null,
      saved.lines.length === 0 ? null : savedLines(h, saved.lines),
    );
  },
);

const doneBody = (h: Html.H<Message>, { category }: TargetRequest, done: CategoryTargets) =>
  h.div
    .key("done")
    .class("grid gap-3")
    .children(
      h.div
        .class("flex items-start gap-3 rounded-xl border border-success/30 bg-success/6 p-4")
        .children(
          Icon(h, CircleCheck, "mt-0.5 size-5 shrink-0 text-success-foreground"),
          h.div
            .class("grid gap-1")
            .children(
              h.p
                .class("font-medium")
                .children(
                  done.sentences.length === 0 ? `${category.name} has no targets now` : "Saved",
                ),
              h.ul
                .class("grid gap-0.5 text-sm text-muted-foreground")
                .children(done.sentences.map((line) => h.li.key(line).children(line))),
            ),
        ),
      done.targets.length === 0
        ? null
        : h.p
            .class("text-sm text-muted-foreground")
            .children(
              "Targets fill in the budget when you apply them: here, from a category's menu, or for every category from the month's menu.",
            ),
    );

const DESCRIPTION =
  "Tell reeve what this category needs. When you apply targets, reeve fills in the budget for you.";

const footerButtons = TargetEditorDefinition.fragment(
  (h, done: CategoryTargets | null, editing: Editing | null, ready: boolean) => {
    const wide = "max-md:flex-1";

    if (done !== null) {
      return [
        Button(h, { variant: "ghost", class: wide })
          .on("click", TargetEditorMessage.Closed())
          .children("Done"),
        done.targets.length === 0
          ? null
          : Button(h, { class: wide, loading: h.isRunning(ApplyCategoryTemplates) })
              .on("click", TargetEditorMessage.ClickedApply())
              .children(`Apply to ${monthName(h.props.request.month)} now`),
      ];
    }

    return editing === null
      ? []
      : [
          Button(h, { variant: "ghost", class: wide })
            .on("click", TargetEditorMessage.Closed())
            .children("Cancel"),
          Button(h, {
            class: wide,
            disabled: !ready,
            loading: h.isRunning(SetCategoryTargets),
          })
            .on("click", TargetEditorMessage.ClickedSave())
            .children("Save"),
        ];
  },
);

export const TargetEditor = TargetEditorDefinition.make({
  init: () => ({ draft: null, added: 0, picking: false, done: null }),
  update: ($, message) => {
    const { props, reads } = $;
    const { category, month } = props.request;
    const envelope = reads.book.settings.budgetType === "envelope";
    const editing = editingOf(props, $.model);

    const change = (next: (draft: TargetDraft, now: Editing) => TargetDraft) =>
      editing === null ? $.model : $.evolve({ draft: next(editing.draft, editing) });

    return TargetEditorMessage.match(message, {
      ChangedTarget: ({ entry }) =>
        change((draft) => ({
          ...draft,
          entries: draft.entries.map((each) => (each.key === entry.key ? entry : each)),
        })),
      RemovedTarget: ({ key }) =>
        change((draft) => ({
          ...draft,
          entries: draft.entries.filter((each) => each.key !== key),
        })),
      ClickedAdd: () => $.evolve({ picking: true }),
      CancelledAdd: () => $.evolve({ picking: false }),
      PickedKind: ({ kind }) =>
        editing === null
          ? $.model
          : $.evolve({
              picking: false,
              added: (added) => added + 1,
              draft: {
                ...editing.draft,
                entries: [
                  ...editing.draft.entries,
                  { key: `added-${$.model.added}`, target: newTarget(kind, editing.context) },
                ],
              },
            }),
      ChangedLeftovers: ({ form }) => change((draft) => ({ ...draft, leftovers: form })),
      AddedPool: () =>
        editing === null
          ? $.model
          : $.evolve({
              added: (added) => added + 1,
              draft: {
                ...editing.draft,
                leftovers: withNewPool(editing.draft.leftovers, `added-${$.model.added}`),
              },
            }),
      ClickedSave: () => {
        if (editing === null || !isReady(editing, envelope)) {
          return $.model;
        }

        const targets = editing.draft.entries.map(({ target }) => target);
        const leftovers = envelope ? leftoverRules(editing.draft.leftovers) : null;

        return $.run(
          SetCategoryTargets.make({
            params: { book: reads.book.id, category: category.id },
            payload: leftovers === null ? { targets } : { targets, leftovers },
          }).pipe(
            Command.match({
              onSuccess: (saved) => TargetEditorMessage.SucceededSave({ saved }),
              onFailure: failed,
            }),
          ),
        );
      },
      SucceededSave: ({ saved }) => $.evolve({ done: saved }),
      ClickedApply: () =>
        $.run(
          ApplyCategoryTemplates.make({
            params: { book: reads.book.id, month, category: category.id },
          }).pipe(
            Command.match({
              onSuccess: (result) =>
                TargetEditorMessage.SucceededApply({ toast: appliedToast(result) }),
              onFailure: failed,
            }),
          ),
        ),
      SucceededApply: ({ toast }) => $.run(Notify.make(toast)).emit(TargetEditorEvents.Closed()),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
      Closed: () => $.emit(TargetEditorEvents.Closed()),
    });
  },
  view: (h, model) => {
    const { request } = h.props;
    const { done, picking } = model;
    const editing = editingOf(h.props, model);

    const ready =
      editing !== null && isReady(editing, h.reads.book.settings.budgetType === "envelope");

    const footer = footerButtons(h, done, editing, ready);

    const shared = {
      key: "targets",
      open: h.props.open,
      title: `Targets for ${request.category.name}`,
      description: DESCRIPTION,
      onClose: TargetEditorMessage.Closed(),
    };

    const body = h.div
      .class("contents")
      .children(
        done === null ? null : doneBody(h, request, done),
        done === null && editing !== null ? editorBody(h, editing, { picking, ready }) : null,
        done === null && editing === null
          ? h.div.key("loading").class("flex justify-center p-8").children(Spinner(h))
          : null,
      );

    return h.reads.screen.phone
      ? BottomSheet(h, {
          ...shared,
          children: [
            h.div
              .class("grid gap-4")
              .children(
                body,
                h.div
                  .key("footer")
                  .class("sticky bottom-0 -mx-4 flex gap-2 border-t bg-popover px-4 py-3")
                  .children(footer),
              ),
          ],
        })
      : Dialog(h, {
          ...shared,
          class: "max-w-xl",
          panelClass: "grid gap-4",
          children: [body],
          footer: [h.div.class("contents").children(footer)],
        });
  },
});
