import { Payee, PayeeActivity } from "@reeve/contract";
import { Match, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { TextArea } from "@reeve/ui-next/textarea";
import { writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import { PayeeRules } from "#rules/components/PayeeRules";
import { draftForPayee, RuleDraftSchema } from "#rules/draft";
import { payeePane, PayeeRequestSchema } from "../request.ts";
import { draftOf, isEdited, namesake, planSave } from "../save-plan.ts";
import { CreatePayee } from "../services/CreatePayee.ts";
import { MergePayees } from "../services/MergePayees.ts";
import { UpdatePayee } from "../services/UpdatePayee.ts";
import { FollowImports, SwitchRow } from "./FollowImports.ts";

export const PayeeEditorMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedDescription: { description: Schema.String },
  ToggledLearn: { learn: Schema.Boolean },
  ToggledFollow: { follow: Schema.Boolean },
  SubmittedForm: {},
  RequestedSave: {},
  ClickedCancel: {},
  RequestedRule: { rule: RuleDraftSchema },
  SucceededSave: { created: Schema.NullOr(Schema.String) },
  FailedSave: { message: Schema.String },
});

export const PayeeEditorEvents = UiSchema.TaggedEnum({ Created: { name: Schema.String } });

const outcome = (created: string | null) => ({
  onSuccess: () => PayeeEditorMessage.SucceededSave({ created }),
  onFailure: (problem: { readonly message: string }) =>
    PayeeEditorMessage.FailedSave({ message: describeFailure(problem).message }),
});

const DraftSchema = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
  learn: Schema.Boolean,
  follow: Schema.Boolean,
});

const PayeeEditorDefinition = Html.component({
  name: "PayeeEditor",
  props: Schema.Struct({
    payee: Schema.NullOr(PayeeActivity),
    everyone: Schema.Array(Payee),
  }),
  model: DraftSchema,
  message: PayeeEditorMessage,
  events: PayeeEditorEvents,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      report: (draft, { payee }) => ({ dirty: isEdited(draft, payee) }),
      onChange: ({ saveAsked }) => (saveAsked ? PayeeEditorMessage.RequestedSave() : undefined),
    },
  },
});

const handles = PayeeEditorDefinition.update(($) => $.model);

const save = ($: Parameters<typeof handles>[0], merging: boolean) => {
  const { book } = $.reads;
  const plan = planSave({ ...$.props, draft: $.model, merging });
  const saving = $.send(Pane, PaneMessage.StartedSave());

  return Match.value(plan).pipe(
    Match.discriminatorsExhaustive("kind")({
      refuse: ({ reason }) => $.send(Pane, PaneMessage.FailedSave({ message: reason })),
      create: ({ description, name }) =>
        saving.run(
          CreatePayee.make(writeTo(book, { name, description })).pipe(Command.match(outcome(name))),
        ),
      update: ({ id, kind: _kind, ...payload }) =>
        saving.run(
          UpdatePayee.make({ params: { book: book.id, id }, payload }).pipe(
            Command.match(outcome(null)),
          ),
        ),
      merge: ({ merge, renameImports, target }) =>
        saving.run(
          MergePayees.make(writeTo(book, { target, merge: [merge], renameImports })).pipe(
            Command.match(outcome(null)),
          ),
        ),
    }),
  );
};

export const PayeeEditor = PayeeEditorDefinition.make({
  init: ($) => draftOf($.props.payee),
  update: ($, message) =>
    PayeeEditorMessage.match(message, {
      UpdatedName: ({ name }) => $.evolve({ name }),
      UpdatedDescription: ({ description }) => $.evolve({ description }),
      ToggledLearn: ({ learn }) => $.evolve({ learn }),
      ToggledFollow: ({ follow }) => $.evolve({ follow }),
      SubmittedForm: () => save($, true),
      RequestedSave: () => save($, false),
      ClickedCancel: () => $.send(Pane, PaneMessage.CancelledEditor()),
      RequestedRule: ({ rule }) =>
        $.props.payee === null
          ? $.model
          : $.send(
              Pane,
              payeePane.open(
                PayeeRequestSchema.WritingRule({ rule }),
                PayeeRequestSchema.Editing({ payee: $.props.payee }),
              ),
            ),
      SucceededSave: ({ created }) => {
        const saved = $.send(Pane, PaneMessage.SucceededSave());

        return created === null ? saved : saved.emit(PayeeEditorEvents.Created({ name: created }));
      },
      FailedSave: (problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
    }),
  view: (h, draft) => {
    const { everyone, payee } = h.props;
    const { saving } = h.reads.pane;
    const name = draft.name.trim();
    const taken = namesake(everyone, payee, name);
    const formId = h.id("form");

    const count = plural(
      everyone.find(({ id }) => id === payee?.id)?.transactionCount ?? payee?.transactionCount ?? 0,
      "transaction",
    );

    const hint = () => {
      const line = h.p.class("text-xs text-muted-foreground");

      if (taken !== undefined) {
        return line
          .attr("role", "status")
          .children(
            payee === null
              ? `There is already a payee named ${taken.name}.`
              : `There is already a payee named ${taken.name}. Merging moves ${payee.name}'s ${count} on every account, and its rules, there.`,
          );
      }

      return payee === null
        ? null
        : line.children(
            `A payee is shared by every account: its name and description change on all ${count} that name it.`,
          );
    };

    const submitLabel = () => {
      if (payee === null) {
        return "Create";
      }

      return taken === undefined ? "Save" : `Merge into ${taken.name}`;
    };

    return PaneFrame(h, {
      props: { title: payee === null ? "New payee" : `Edit ${payee.name}` },
      slots: {
        body: h.div.class("grid gap-6").children(
          h.form
            .id(formId)
            .class("grid gap-4")
            .on("submit", PayeeEditorMessage.SubmittedForm())
            .children(
              LabeledField(
                h,
                "Name",
                (id) =>
                  TextInput(h, {
                    id,
                    value: draft.name,
                    onUpdate: (next) => PayeeEditorMessage.UpdatedName({ name: next }),
                  }),
                hint(),
              ),
              payee !== null && name !== "" && name !== payee.name
                ? FollowImports(h, {
                    id: h.id("follow"),
                    name: taken?.name ?? name,
                    checked: draft.follow,
                    onToggle: (follow) => PayeeEditorMessage.ToggledFollow({ follow }),
                  })
                : null,
              LabeledField(h, "Description", () =>
                TextArea(h, {
                  label: "Description",
                  placeholder: "Who this is, for you and your agents",
                  value: draft.description,
                  onUpdate: (description) => PayeeEditorMessage.UpdatedDescription({ description }),
                }),
              ),
              payee === null
                ? null
                : SwitchRow(h, {
                    id: h.id("learn"),
                    label: "Keep its category rule up to date",
                    hint: "When 3 of its last 5 transactions share a category, reeve makes or updates its rule. Off, the rule stays as it is and keeps applying.",
                    checked: draft.learn,
                    onToggle: (learn) => PayeeEditorMessage.ToggledLearn({ learn }),
                  }),
            ),
          payee === null
            ? null
            : PayeeRules(h, {
                props: { payee: payee.id, learns: payee.learnCategories },
                onEmit: {
                  RequestedAdd: () =>
                    PayeeEditorMessage.RequestedRule({ rule: draftForPayee(payee.id, null) }),
                  RequestedRule: ({ rule }) => PayeeEditorMessage.RequestedRule({ rule }),
                },
              }),
        ),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", PayeeEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, {
              type: "submit",
              disabled: name === "" || (payee === null && taken !== undefined),
              loading: saving,
            })
              .attr("form", formId)
              .children(submitLabel()),
          ],
        }),
      },
    });
  },
});
