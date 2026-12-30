import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import type { Html } from "effect/ui/html";
import { FileText, MessageSquare, Zap } from "lucide";
import type { Frame, Script } from "#demos/script";

const STEPS = [
  { icon: FileText, label: "Bank sync: 12 new" },
  { icon: MessageSquare, label: "Payee has “Grocer”" },
  { icon: Zap, label: "Category: Food" },
];

const NONE_LIT = STEPS.length;

export const automationScript: Script = {
  waits: [650, 650, 650, 650],
  start: () => 0,
  stop: () => NONE_LIT,
};

export const Automation = <M>(h: Html.H<M>, { step }: Frame) => {
  const reached = step === NONE_LIT ? -1 : step;

  return h.div.class("flex h-full flex-col justify-center gap-2 p-4 sm:p-5").children(
    STEPS.map(({ icon, label }, index) => {
      const lit = reached === index;
      const done = reached > index;

      return h.div
        .key(label)
        .class("flex flex-col items-start")
        .children(
          h.div
            .class(
              cn(
                "flex h-9 w-full items-center gap-2.5 rounded-lg border bg-background px-3 text-xs shadow-xs/5 transition-[color,border-color,scale] duration-200",
                lit && "scale-[1.02] border-emerald-500/40",
                done && "text-muted-foreground",
              ),
            )
            .children(
              h.span
                .class(
                  "flex size-5 items-center justify-center rounded-md transition-colors duration-200",
                  lit ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground",
                )
                .children(Icon(h, icon, "size-3")),
              label,
              h.span.class(
                "ms-auto size-1.5 rounded-full transition-colors duration-200",
                lit || done ? "bg-emerald-500" : "bg-border",
              ),
            ),
          index === STEPS.length - 1
            ? null
            : h.span
                .class("relative ms-[1.375rem] h-2.5 w-px overflow-hidden bg-border")
                .children(
                  h.span.class(
                    "absolute inset-0 bg-emerald-500 transition-[translate] duration-200 ease-glide",
                    done ? "translate-y-0" : "-translate-y-full",
                  ),
                ),
        );
    }),
  );
};
