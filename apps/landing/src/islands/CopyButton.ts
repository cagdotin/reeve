import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { buttonClass } from "@reeve/ui-next/button";
import { Effect, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Check, Copy, Link } from "lucide";

export const SHOWN_FOR = "1600 millis";

const CopyMessage = UiSchema.TaggedEnum({ ClickedCopy: {}, ShowedCopied: {} });

const SourceSchema = UiSchema.TaggedEnum({
  Text: { text: Schema.String },
  Anchor: { id: Schema.String },
});

export const copyText = SourceSchema.Text;

export const copyAnchor = SourceSchema.Anchor;

const textOf = (source: typeof SourceSchema.Type) =>
  SourceSchema.match(source, {
    Text: ({ text }) => text,
    Anchor: ({ id }) => {
      globalThis.history.replaceState(null, "", `#${id}`);

      return globalThis.location.href;
    },
  });

export const CopyToClipboard = Command.make(
  "CopyToClipboard",
  { args: { source: SourceSchema } },
  ({ source }) =>
    Effect.tryPromise({
      try: () => navigator.clipboard.writeText(textOf(source)),
      catch: () => Component.noop,
    }).pipe(Effect.ignore, Effect.as(Component.noop)),
);

const GUTTER =
  "absolute top-[1.1rem] -left-10 hidden size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground opacity-0 outline-none transition-[opacity,background-color,color,scale] duration-150 ease-out hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.94] group-hover/item:opacity-100 xl:flex";

const INLINE =
  "-ms-2 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-muted-foreground text-xs outline-none transition-[background-color,color,scale] duration-150 ease-out hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]";

export const CopyButton = Html.component({
  name: "CopyButton",
  props: Schema.Struct({
    look: Schema.Literals(["icon", "gutter", "inline"]),
    label: Schema.String,
    copied: Schema.String,
    source: SourceSchema,
  }),
  model: Schema.Struct({ copies: Schema.Finite, copied: Schema.Boolean }),
  message: CopyMessage,
}).make({
  init: () => ({ copies: 0, copied: false }),
  update: {
    ClickedCopy: ($) =>
      $.evolve({ copies: (copies) => copies + 1, copied: true }).run(
        CopyToClipboard.make({ source: $.props.source }),
      ),
    ShowedCopied: ($) => $.evolve({ copied: false }),
  },
  subscriptions: ({ model }) =>
    model.copied
      ? [
          Subscription.make("copied", model.copies, () =>
            Stream.fromEffect(Effect.as(Effect.sleep(SHOWN_FOR), CopyMessage.ShowedCopied())),
          ),
        ]
      : [],
  view: (h, { copied }) => {
    const { look } = h.props;
    const label = copied ? h.props.copied : h.props.label;
    const button = h.button.attr("type", "button").on("click", CopyMessage.ClickedCopy());
    const before = look === "icon" ? Copy : Link;

    const icon = Icon(h, copied ? Check : before, cn(copied && "text-success-foreground"))
      .key(copied ? "copied" : "copy")
      .class(look !== "icon" && "size-3.5", copied && "animate-pop");

    if (look === "inline") {
      return button
        .class(INLINE)
        .children(icon, h.span.attr("aria-live", "polite").children(label));
    }

    return button
      .class(
        look === "icon"
          ? buttonClass({ variant: "ghost", size: "icon-xs" })
          : cn(GUTTER, copied && "opacity-100"),
      )
      .attrs({ "aria-label": label, tabindex: look === "gutter" ? "-1" : undefined })
      .children(icon);
  },
});
