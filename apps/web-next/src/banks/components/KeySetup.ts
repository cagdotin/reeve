import { Redacted, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { LabeledField } from "@reeve/ui-next/field";
import { FileInput, TextInput } from "@reeve/ui-next/input";
import { describeFailure, FailureSchema } from "#api/failure";
import { Group, Row } from "#settings/components/layout";
import { notifyFailure } from "#toasts/services/Notify";
import { FileSchema, ReadKeyFile } from "../services/ReadKeyFile.ts";
import { RemoveBankCredentials } from "../services/RemoveBankCredentials.ts";
import { SetBankCredentials } from "../services/SetBankCredentials.ts";

const CONTROL_PANEL = "https://enablebanking.com/cp/applications";

const DEFAULT_REDIRECT = "https://localhost/reeve";

const KeySchema = Schema.NullOr(Schema.Redacted(Schema.String));

export const KeySetupMessage = UiSchema.TaggedEnum({
  ClickedReplace: {},
  ClickedForget: {},
  ClickedCancel: {},
  UpdatedApplication: { applicationId: Schema.String },
  UpdatedRedirect: { redirectUrl: Schema.String },
  ChoseKeyFile: { files: Schema.Array(FileSchema) },
  CompletedRead: { key: KeySchema },
  Submitted: {},
  SucceededSave: {},
  FailedWrite: FailureSchema.fields,
});

const failed = (problem: { readonly message: string }) =>
  KeySetupMessage.FailedWrite(describeFailure(problem));

const KeySetupDefinition = Html.component({
  name: "KeySetup",
  props: Schema.Struct({
    applicationId: Schema.NullOr(Schema.String),
    redirectUrl: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    editing: Schema.Boolean,
    applicationId: Schema.String,
    redirectUrl: Schema.String,
    key: KeySchema,
  }),
  message: KeySetupMessage,
});

const savedKey = KeySetupDefinition.fragment((h) =>
  Row(h, {
    label: "Application",
    hint: h.props.applicationId,
    control: h.div
      .class("flex gap-2")
      .children(
        Button(h, { variant: "outline" })
          .on("click", KeySetupMessage.ClickedReplace())
          .children("Replace key…"),
        Button(h, { variant: "ghost" })
          .on("click", KeySetupMessage.ClickedForget())
          .children("Forget key"),
      ),
  }),
);

export const KeySetup = KeySetupDefinition.make({
  init: ($) => ({
    editing: $.props.applicationId === null,
    applicationId: $.props.applicationId ?? "",
    redirectUrl: $.props.redirectUrl ?? DEFAULT_REDIRECT,
    key: null,
  }),
  update: {
    ClickedReplace: ($) => $.evolve({ editing: true }),
    ClickedCancel: ($) => $.evolve({ editing: false }),
    ClickedForget: ($) =>
      $.run(
        RemoveBankCredentials.make({}).pipe(
          Command.match({ onSuccess: () => Component.noop, onFailure: failed }),
        ),
      ),
    UpdatedApplication: ($, { applicationId }) => $.evolve({ applicationId }),
    UpdatedRedirect: ($, { redirectUrl }) => $.evolve({ redirectUrl }),
    ChoseKeyFile: ($, { files: [file] }) =>
      file === undefined
        ? $.evolve({ key: null })
        : $.run(
            ReadKeyFile.make({ file }).pipe(
              Command.map((key) => KeySetupMessage.CompletedRead({ key })),
            ),
          ),
    CompletedRead: ($, { key }) => $.evolve({ key }),
    Submitted: ($) => {
      const { applicationId, key, redirectUrl } = $.model;

      return key === null
        ? $.model
        : $.run(
            SetBankCredentials.make({
              payload: {
                applicationId: applicationId.trim(),
                key: Redacted.value(key),
                redirectUrl: redirectUrl.trim(),
              },
            }).pipe(
              Command.match({
                onSuccess: () => KeySetupMessage.SucceededSave(),
                onFailure: failed,
              }),
            ),
          );
    },
    SucceededSave: ($) => $.evolve({ key: null, editing: false }),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    if (!model.editing) {
      return Group(h, "Enable Banking", [savedKey(h)]);
    }

    return Group(h, "Enable Banking", [
      h.form
        .class("flex max-w-xl flex-col gap-4 py-4")
        .on("submit", KeySetupMessage.Submitted())
        .children(
          h.p
            .class("text-sm text-muted-foreground")
            .children(
              "reeve reads your banks through an application you register yourself, free, at ",
              h.a
                .class("underline")
                .attrs({ href: CONTROL_PANEL, target: "_blank", rel: "noreferrer" })
                .children("Enable Banking"),
              ". Register it for production, link your own accounts to it there, and give reeve the key it downloads. The key stays in this computer's reeve folder and never leaves it.",
            ),
          LabeledField(h, "Application ID", (id) =>
            TextInput(h, {
              id,
              required: true,
              value: model.applicationId,
              onUpdate: (applicationId) => KeySetupMessage.UpdatedApplication({ applicationId }),
            }),
          ),
          LabeledField(h, "Private key (.pem file)", (id) =>
            FileInput(h, {
              id,
              accept: ".pem",
              required: true,
              onChoose: (files) => KeySetupMessage.ChoseKeyFile({ files }),
            }),
          ),
          LabeledField(h, "Redirect address", (id) =>
            TextInput(h, {
              id,
              required: true,
              value: model.redirectUrl,
              onUpdate: (redirectUrl) => KeySetupMessage.UpdatedRedirect({ redirectUrl }),
            }),
          ),
          h.p
            .class("text-xs text-muted-foreground")
            .children(
              "Register this same address for the application. It only has to start with https: nothing needs to answer there.",
            ),
          h.div.class("flex gap-2").children(
            Button(h, {
              type: "submit",
              disabled: model.key === null || h.isRunning(SetBankCredentials),
            }).children("Save"),
            h.props.applicationId === null
              ? null
              : Button(h, { variant: "ghost" })
                  .on("click", KeySetupMessage.ClickedCancel())
                  .children("Cancel"),
          ),
        ),
    ]);
  },
});
