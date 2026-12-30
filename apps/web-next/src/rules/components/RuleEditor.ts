import {
  RuleAction,
  RuleCondition,
  RuleConditionsOp,
  RuleStage,
  SavedRule,
} from "@reeve/contract/catalog";
import { accountLimits } from "@reeve/contract/rules";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { CalendarClock, Globe, Plus, Wallet } from "@reeve/ui-next/icons";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { ToggleGroup } from "@reeve/ui-next/toggle-group";
import { scopeInput, scopePhrase, scopeSearch } from "#accounts/scope";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { added, changed, without } from "#components/keyed-rows";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions, PaneSection } from "#pane/form";
import { AppRoute } from "#routes";
import { ListSchedules } from "#schedules/queries/ListSchedules";
import { Notify, notifyFailure } from "#toasts/services/Notify";
import { choicesOf } from "../choices.ts";
import { RuleDraftSchema, scheduleConditions } from "../draft.ts";
import {
  deletesTransactions,
  EditedRuleSchema,
  fieldsOf,
  isEdited,
  newCategory,
  openedRule,
  refusalOf,
  transactions,
} from "../editing.ts";
import { newAction, newCondition, STAGES } from "../model.ts";
import { namesOf } from "../names.ts";
import { ListRules } from "../queries/ListRules.ts";
import { PreviewRule } from "../queries/PreviewRule.ts";
import { recordQueries, recordsOf } from "../record-queries.ts";
import { ruleWithConditions } from "../rules.ts";
import { reachText } from "../sentence.ts";
import { ApplyRules } from "../services/ApplyRules.ts";
import { CreateRule } from "../services/CreateRule.ts";
import { UpdateRule } from "../services/UpdateRule.ts";
import { ActionRow, ConditionRow } from "./editor-rows.ts";
import { MatchPreview, PREVIEWED } from "./match-preview.ts";

export const RuleEditorMessage = UiSchema.TaggedEnum({
  PickedStage: { stage: RuleStage },
  PickedJoin: { conditionsOp: RuleConditionsOp },
  ChangedCondition: { id: Schema.Finite, condition: RuleCondition },
  ClickedAddCondition: {},
  ClickedRemoveCondition: { id: Schema.Finite },
  ChangedAction: { id: Schema.Finite, action: RuleAction },
  ClickedAddAction: {},
  ClickedRemoveAction: { id: Schema.Finite },
  ClickedCancel: {},
  ClickedApply: {},
  RequestedSave: {},
  SucceededSave: { saved: SavedRule },
  SucceededApply: { changed: Schema.Int },
  FailedApply: FailureSchema.fields,
  AnnouncedSave: {},
  FailedSave: { message: Schema.String },
});

const isStage = Schema.is(RuleStage);

const isJoin = Schema.is(RuleConditionsOp);

const JOINS = [
  { value: "and", label: "all" },
  { value: "or", label: "any" },
];

const outcome = {
  onSuccess: (saved: SavedRule) => RuleEditorMessage.SucceededSave({ saved }),
  onFailure: (problem: { readonly message: string }) =>
    RuleEditorMessage.FailedSave({ message: describeFailure(problem).message }),
};

const RuleEditorDefinition = Html.component({
  name: "RuleEditor",
  props: Schema.Struct({ rule: RuleDraftSchema, scope: Schema.String }),
  model: Schema.Struct({
    ...EditedRuleSchema.fields,
    applying: Schema.Boolean,
    confirmedFor: Schema.NullOr(Schema.Finite),
  }),
  message: RuleEditorMessage,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      report: (model, { rule }) => ({ dirty: isEdited(model, rule) }),
      onChange: ({ saveAsked }) => (saveAsked ? RuleEditorMessage.RequestedSave() : undefined),
    },
  },
  queries: {
    ...recordQueries,
    rules: { query: ListRules, args: ({ reads }) => inBook(reads.book, {}) },
    schedules: {
      query: ListSchedules,
      args: ({ reads }) => inBook(reads.book, {}),
    },
    preview: {
      query: PreviewRule,
      args: ({ model, props, reads }) => {
        const { actions, conditions, conditionsOp } = fieldsOf(model);
        const category = newCategory(props.rule, actions);
        const input = { conditions, conditionsOp, limit: PREVIEWED };

        return conditions.length === 0
          ? undefined
          : writeTo(reads.book, category === null ? input : { ...input, category });
      },
    },
    here: {
      query: PreviewRule,
      args: ({ model, props, reads }) => {
        const { conditions, conditionsOp } = fieldsOf(model);

        return conditions.length === 0 || props.scope === "all"
          ? undefined
          : writeTo(reads.book, {
              ...scopeInput(props.scope),
              conditions,
              conditionsOp,
              limit: 0,
            });
      },
    },
  },
});

const handles = RuleEditorDefinition.update(($) => $.model);

type Step = Parameters<typeof handles>[0];

const save = ($: Step, applying: boolean) => {
  const { book } = $.reads;
  const fields = fieldsOf($.model);
  const refusal = refusalOf(fields);
  const { id } = $.props.rule;

  if (refusal !== null) {
    return $.send(Pane, PaneMessage.FailedSave({ message: refusal }));
  }

  const payload = { ...fields, recategorize: !applying };

  return $.evolve({ applying })
    .send(Pane, PaneMessage.StartedSave())
    .run(
      id === undefined
        ? CreateRule.make(writeTo(book, payload)).pipe(Command.match(outcome))
        : UpdateRule.make({ params: { book: book.id, id }, payload }).pipe(Command.match(outcome)),
    );
};

const deletingIn = ({ model, queries }: Pick<Step, "model" | "queries">) =>
  deletesTransactions(fieldsOf(model))
    ? AsyncResult.getOrElse(queries.preview, () => ({ transactions: 0 })).transactions
    : 0;

const recategorizing = ({ model, props, queries }: Pick<Step, "model" | "props" | "queries">) => {
  const category = newCategory(props.rule, fieldsOf(model).actions);

  return (
    choicesOf(recordsOf(queries)).categories.find(({ value }) => value === category)?.label ??
    "the category"
  );
};

const announce = ($: Step, title: string) =>
  $.run(
    Notify.make({ title, type: "success" }).pipe(Command.as(RuleEditorMessage.AnnouncedSave())),
  );

const scheduleNotice = RuleEditorDefinition.fragment((h, name: string | null) =>
  h.p.class("flex items-start gap-2 rounded-md bg-muted px-2.5 py-1.5 text-[13px]").children(
    Icon(h, CalendarClock, "mt-0.5 size-3.5 shrink-0 text-muted-foreground"),
    h.span.children(
      `This rule belongs to the schedule ${name ?? "without a name"}. Its payee, account, amount and date stay as the schedule sets them; `,
      h.a
        .class("underline")
        .attr("href", AppRoute.Schedules.href({ search: scopeSearch("all") }))
        .children("change them on Schedules"),
      ". You can add conditions and actions here.",
    ),
  ),
);

export const RuleEditor = RuleEditorDefinition.make({
  init: ($) => ({ ...openedRule($.props.rule), applying: false, confirmedFor: null }),
  update: ($, message) =>
    RuleEditorMessage.match(message, {
      PickedStage: ({ stage }) => $.evolve({ stage }),
      PickedJoin: ({ conditionsOp }) => $.evolve({ conditionsOp }),
      ChangedCondition: ({ condition, id }) =>
        $.evolve({ conditions: (rows) => changed(rows, id, condition) }),
      ClickedAddCondition: () => $.evolve({ conditions: (rows) => added(rows, newCondition()) }),
      ClickedRemoveCondition: ({ id }) => $.evolve({ conditions: (rows) => without(rows, id) }),
      ChangedAction: ({ action, id }) => $.evolve({ actions: (rows) => changed(rows, id, action) }),
      ClickedAddAction: () => $.evolve({ actions: (rows) => added(rows, newAction()) }),
      ClickedRemoveAction: ({ id }) => $.evolve({ actions: (rows) => without(rows, id) }),
      ClickedCancel: () => $.send(Pane, PaneMessage.CancelledEditor()),
      ClickedApply: () => {
        const deleting = deletingIn($);

        return deleting > 0 && $.model.confirmedFor !== deleting
          ? $.evolve({ confirmedFor: deleting })
          : save($, true);
      },
      RequestedSave: () => save($, false),
      SucceededSave: ({ saved }) => {
        if ($.model.applying) {
          return $.run(
            ApplyRules.make(writeTo($.reads.book, { rule: saved.id })).pipe(
              Command.match({
                onSuccess: ({ deleted, updated }) =>
                  RuleEditorMessage.SucceededApply({ changed: updated.length + deleted.length }),
                onFailure: (problem) => RuleEditorMessage.FailedApply(describeFailure(problem)),
              }),
            ),
          );
        }

        return saved.recategorized.length === 0
          ? $.send(Pane, PaneMessage.SucceededSave())
          : announce($, `Set ${recategorizing($)} on ${transactions(saved.recategorized.length)}`);
      },
      SucceededApply: ({ changed: count }) =>
        announce($, `Applied the rule to ${transactions(count)}`),
      FailedApply: (problem) =>
        $.run(notifyFailure(problem).pipe(Command.as(RuleEditorMessage.AnnouncedSave()))),
      AnnouncedSave: () => $.send(Pane, PaneMessage.SucceededSave()),
      FailedSave: (problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
    }),
  view: (h, model) => {
    const { rule, scope } = h.props;
    const { book, pane } = h.reads;
    const fields = fieldsOf(model);
    const { actions, conditions, conditionsOp } = fields;
    const records = recordsOf(h.queries);
    const names = namesOf(records);
    const choices = choicesOf(records);

    const schedule = AsyncResult.getOrElse(h.queries.schedules, () => []).find(
      ({ ruleId }) => ruleId === rule.id,
    );

    const scheduled =
      schedule !== undefined ||
      (AsyncResult.isInitial(h.queries.schedules) &&
        actions.some(({ op }) => op === "link-schedule"));

    const owned = scheduled ? scheduleConditions(rule.conditions ?? []) : new Set();
    const limited = accountLimits({ conditions, conditionsOp }).length > 0;
    const failure = AsyncResult.error(h.queries.preview);

    const error =
      conditions.length > 0 && AsyncResult.isFailure(h.queries.preview) && Option.isSome(failure)
        ? describeFailure(failure.value).message
        : null;

    const preview = () => {
      if (conditions.length === 0) {
        return { rows: [], transactions: 0 };
      }

      return error === null ? Option.getOrNull(AsyncResult.value(h.queries.preview)) : null;
    };

    const here = AsyncResult.value(h.queries.here);
    const deleting = deletingIn({ model, queries: h.queries });
    const confirming = deleting > 0 && model.confirmedFor === deleting;
    const disabled = refusalOf(fields) !== null;

    return PaneFrame(h, {
      props: { title: rule.id === undefined ? "New rule" : "Edit rule" },
      slots: {
        body: h.div.class("grid gap-6").children(
          PaneSection(h, {
            title: "Stage",
            children: [
              h.div.class("flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]").children(
                ToggleGroup(h, {
                  key: "stage",
                  class: "rounded-md bg-muted p-0.5",
                  itemClass:
                    "h-7 min-w-7 px-2.5 sm:h-7 sm:min-w-7 data-pressed:bg-background data-pressed:shadow-xs",
                  label: "Stage",
                  items: STAGES,
                  value: model.stage,
                  onPick: (stage) =>
                    RuleEditorMessage.PickedStage({ stage: isStage(stage) ? stage : model.stage }),
                }),
                h.span
                  .class("text-xs text-muted-foreground")
                  .children(STAGES.find(({ value }) => value === model.stage)?.about),
              ),
              schedule === undefined ? null : scheduleNotice(h, schedule.name),
            ],
          }),
          PaneSection(h, {
            title: "When",
            children: [
              h.section
                .class("grid gap-2")
                .attr("aria-label", "Conditions")
                .children(
                  !scheduled && model.conditions.length > 1
                    ? h.div
                        .key("join")
                        .class("flex items-center gap-2 text-[13px] text-muted-foreground")
                        .children(
                          "Match",
                          ChoiceSelect(h, {
                            key: "join",
                            props: {
                              items: JOINS,
                              label: "Match",
                              value: conditionsOp,
                              class: "w-20 min-w-0",
                            },
                            onEmit: {
                              Picked: ({ value }) =>
                                isJoin(value)
                                  ? RuleEditorMessage.PickedJoin({ conditionsOp: value })
                                  : undefined,
                            },
                          }),
                          "of these",
                        )
                    : null,
                  model.conditions.map(({ id, value }, index) =>
                    ConditionRow(h, {
                      id,
                      word: index === 0 ? "If" : conditionsOp,
                      book,
                      choices,
                      names,
                      condition: value,
                      locked: owned.has(value),
                      onChange: (condition) =>
                        RuleEditorMessage.ChangedCondition({ id, condition }),
                      onRemove: RuleEditorMessage.ClickedRemoveCondition({ id }),
                    }),
                  ),
                  Button(h, { variant: "ghost", class: "justify-self-start" })
                    .key("add")
                    .on("click", RuleEditorMessage.ClickedAddCondition())
                    .children(Icon(h, Plus), "Add condition"),
                ),
              h.p.class("flex items-start gap-2 text-xs text-muted-foreground").children(
                Icon(h, limited ? Wallet : Globe, "mt-px size-3.5 shrink-0"),
                reachText(fields, names, (amount) => money(book, amount)),
              ),
            ],
          }),
          PaneSection(h, {
            title: "Then",
            children: [
              h.section
                .class("grid gap-2")
                .attr("aria-label", "Actions")
                .children(
                  model.actions.map(({ id, value }, index) =>
                    ActionRow(h, {
                      id,
                      word: index === 0 ? "then" : "and",
                      book,
                      choices,
                      names,
                      action: value,
                      locked: scheduled && value.op === "link-schedule",
                      onChange: (action) => RuleEditorMessage.ChangedAction({ id, action }),
                      onRemove: RuleEditorMessage.ClickedRemoveAction({ id }),
                    }),
                  ),
                  Button(h, { variant: "ghost", class: "justify-self-start" })
                    .key("add")
                    .on("click", RuleEditorMessage.ClickedAddAction())
                    .children(Icon(h, Plus), "Add action"),
                ),
            ],
          }),
          PaneSection(h, {
            title: "Matches",
            children: [
              MatchPreview(h, {
                book,
                conditions,
                preview: preview(),
                error,
                here: Option.match(here, {
                  onNone: () => null,
                  onSome: ({ transactions: count }) =>
                    scope === "all"
                      ? null
                      : { count, where: scopePhrase(scope, names.accounts.get(scope)) },
                }),
                category: recategorizing({ model, props: h.props, queries: h.queries }),
                deletes: deletesTransactions(fields),
                similar:
                  ruleWithConditions(
                    AsyncResult.getOrElse(h.queries.rules, () => []),
                    fields,
                    rule.id,
                  ) !== undefined,
              }),
            ],
          }),
        ),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", RuleEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, {
              variant: confirming ? "destructive" : "outline",
              disabled,
              loading: pane.saving && model.applying,
            })
              .attr(
                "title",
                "Save, then apply all its actions, not just the category, to every transaction it matches",
              )
              .on("click", RuleEditorMessage.ClickedApply())
              .children(confirming ? `Delete ${transactions(deleting)}` : "Save and apply"),
            Button(h, { disabled, loading: pane.saving && !model.applying })
              .on("click", RuleEditorMessage.RequestedSave())
              .children("Save rule"),
          ],
        }),
      },
    });
  },
});
