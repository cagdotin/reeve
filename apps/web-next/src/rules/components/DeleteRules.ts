import { RuleActivity } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { notifyFailure } from "#toasts/services/Notify";
import { deletionOf } from "../deletion.ts";
import { namesOf } from "../names.ts";
import { recordQueries, recordsOf } from "../record-queries.ts";
import { ruleSentence } from "../sentence.ts";
import { DeleteRules as DeleteRulesCommand } from "../services/DeleteRules.ts";

const DeleteRulesMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Closed: {},
  SucceededDelete: { count: Schema.Int },
  FailedDelete: FailureSchema.fields,
});

export const DeleteRulesEvents = UiSchema.TaggedEnum({
  Closed: {},
  Deleted: { count: Schema.Int },
});

export const DeleteRules = Html.component({
  name: "DeleteRules",
  props: Schema.Struct({ rules: Schema.Array(RuleActivity), open: Schema.Boolean }),
  model: Schema.Null,
  message: DeleteRulesMessage,
  events: DeleteRulesEvents,
  reads: { book: OpenBook },
  queries: recordQueries,
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeleteRulesCommand.make(writeTo($.reads.book, { ids: deletionOf($.props.rules).ids })).pipe(
          Command.match({
            onSuccess: ({ deleted }) =>
              DeleteRulesMessage.SucceededDelete({ count: deleted.length }),
            onFailure: (problem) => DeleteRulesMessage.FailedDelete(describeFailure(problem)),
          }),
        ),
      ),
    Closed: ($) => $.emit(DeleteRulesEvents.Closed()),
    SucceededDelete: ($, { count }) => $.emit(DeleteRulesEvents.Deleted({ count })),
    FailedDelete: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { consequence, ids, only, title } = deletionOf(h.props.rules);
    const names = namesOf(recordsOf(h.queries));

    return Dialog(h, {
      key: "delete",
      open: h.props.open,
      class: "max-w-lg",
      title,
      description: h.span.children(
        only === null
          ? null
          : `${ruleSentence(only, names, (amount) => money(h.reads.book, amount))}.`,
        only === null ? null : h.br,
        consequence,
      ),
      onClose: DeleteRulesMessage.Closed(),
      footer: [
        Button(h, { variant: "ghost" }).on("click", DeleteRulesMessage.Closed()).children("Cancel"),
        Button(h, {
          variant: "destructive",
          disabled: ids.length === 0,
          loading: h.isRunning(DeleteRulesCommand),
        })
          .on("click", DeleteRulesMessage.ClickedDelete())
          .children("Delete"),
      ],
    });
  },
});
