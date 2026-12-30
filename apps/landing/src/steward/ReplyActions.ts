import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { RotateCcw, ThumbsDown, ThumbsUp } from "lucide";
import { CopyButton, copyText } from "#islands/CopyButton";

const VoteSchema = Schema.Literals(["up", "down"]);

const ReplyActionsMessage = UiSchema.TaggedEnum({
  ClickedVote: { vote: VoteSchema },
  ClickedRetry: {},
});

export const ReplyActionsEvents = UiSchema.TaggedEnum({ Retried: {} });

const VOTES = [
  { vote: "up", label: "Good reply", icon: ThumbsUp },
  { vote: "down", label: "Bad reply", icon: ThumbsDown },
] as const;

export const ReplyActions = Html.component({
  name: "ReplyActions",
  props: Schema.Struct({ text: Schema.String }),
  model: Schema.Struct({ vote: Schema.NullOr(VoteSchema) }),
  message: ReplyActionsMessage,
  events: ReplyActionsEvents,
}).make({
  init: () => ({ vote: null }),
  update: {
    ClickedVote: ($, { vote }) => $.evolve({ vote: (was) => (was === vote ? null : vote) }),
    ClickedRetry: ($) => $.emit(ReplyActionsEvents.Retried()),
  },
  view: (h, model) =>
    h.div
      .class(
        "-ms-1.5 mt-2 flex animate-rise items-center gap-0.5 text-muted-foreground [--rise:0px]",
      )
      .children(
        CopyButton(h, {
          props: {
            look: "icon",
            label: "Copy reply",
            copied: "Copied",
            source: copyText({ text: h.props.text }),
          },
        }),
        VOTES.map(({ icon, label, vote }) =>
          Button(h, {
            variant: "ghost",
            size: "icon-xs",
            class: model.vote === vote ? "bg-accent text-foreground" : undefined,
          })
            .key(vote)
            .attrs({ "aria-label": label, "aria-pressed": `${model.vote === vote}` })
            .on("click", ReplyActionsMessage.ClickedVote({ vote }))
            .children(Icon(h, icon)),
        ),
        Button(h, { variant: "ghost", size: "icon-xs" })
          .attr("aria-label", "Regenerate reply")
          .on("click", ReplyActionsMessage.ClickedRetry())
          .children(Icon(h, RotateCcw)),
      ),
});
