import { Queue, Stream } from "effect";
import { Mount } from "effect/ui";
import { treeOf } from "@reeve/ui/tree";
import { answerKeys } from "#shell/services/listen";

const OWN_ENTER = "button:not([role=checkbox]), a";

const isPicking = (form: HTMLElement, event: KeyboardEvent): boolean =>
  !event.metaKey &&
  !event.ctrlKey &&
  treeOf(form).querySelector("[role=listbox][data-open]") !== null;

const isSubmit = (form: HTMLElement, event: KeyboardEvent): boolean =>
  event.key === "Enter" &&
  !event.shiftKey &&
  !event.isComposing &&
  !event.defaultPrevented &&
  !isPicking(form, event) &&
  !(event.target instanceof Element && event.target.closest(OWN_ENTER) !== null);

export const SubmitKey = Mount.makeStream("SubmitKey", {}, (form: HTMLElement) =>
  Stream.callback<true>((queue) =>
    answerKeys(form, (event) => {
      if (isSubmit(form, event)) {
        event.preventDefault();
        Queue.offerUnsafe(queue, true);
      }
    }),
  ),
);
