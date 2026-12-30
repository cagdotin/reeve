import { Queue, Stream } from "effect";
import { Mount } from "effect/ui";
import { answerKeys } from "#shell/services/listen";

const OWN_ENTER = "button:not([role=checkbox]), a";

const isPicking = (event: KeyboardEvent): boolean =>
  !event.metaKey && !event.ctrlKey && document.querySelector("[role=listbox][data-open]") !== null;

export const isSubmit = (event: KeyboardEvent): boolean =>
  event.key === "Enter" &&
  !event.shiftKey &&
  !event.isComposing &&
  !event.defaultPrevented &&
  !isPicking(event) &&
  !(event.target instanceof Element && event.target.closest(OWN_ENTER) !== null);

export const SubmitKey = Mount.makeStream("SubmitKey", {}, (form: HTMLElement) =>
  Stream.callback<true>((queue) =>
    answerKeys(form, (event) => {
      if (isSubmit(event)) {
        event.preventDefault();
        Queue.offerUnsafe(queue, true);
      }
    }),
  ),
);
