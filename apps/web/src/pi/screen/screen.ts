import { Effect, Schedule } from "effect";
import { focusedElement } from "@reeve/ui/tree";
import { FIELDS, isDrawn, isSecret, nameOf, valueOf } from "./names.ts";
import { planFill } from "./plan-fill.ts";
import type { FieldNow, Wanted } from "./plan-fill.ts";
import { printScreen } from "./print.ts";
import { readScreen } from "./read.ts";
import { Refs } from "./refs.ts";

const MARK = "data-pointed";

const MARKED_FOR = "5 seconds";

const SETTLES = "60 millis";

const TRIES = 100;

interface Target {
  readonly ref: string | null;
  readonly transaction: string | null;
}

interface Fill {
  readonly form: string | null;
  readonly fields: readonly Wanted[];
}

interface Filled {
  readonly done: boolean;
  readonly why: string;
}

const failed = (why: string): Filled => ({ done: false, why });

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden;

const put = (field: Element, value: string) => {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    field.value = value;
    field.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
  } else if (field instanceof HTMLElement && valueOf(field) !== value) {
    field.click();
  }
};

const kindOf = (field: Element): FieldNow["kind"] => {
  if (field.matches("[role=checkbox],[role=switch]")) {
    return "check";
  }
  return field.matches("input,textarea") ? "text" : "other";
};

const apply = (steps: readonly { readonly element: Element; readonly value: string }[]) =>
  Effect.forEach(
    steps,
    ({ element, value }) =>
      Effect.sync(() => {
        put(element, value);
      }).pipe(Effect.andThen(Effect.sleep(SETTLES))),
    { discard: true },
  );

export interface ScreenHost {
  readonly unsaved: () => boolean;
  readonly openForm: (form: string | null) => Effect.Effect<void>;
}

export const screenOf = (root: Element, host: ScreenHost) => {
  const refs = new Refs();
  const left = new WeakMap<Element, string>();

  const remember = ({ target }: Event) => {
    const field = target instanceof Element ? target.closest(FIELDS) : null;
    if (field !== null && !left.has(field) && !isSecret(field)) {
      left.set(field, valueOf(field));
    }
  };
  root.addEventListener("focusin", remember, { capture: true });
  root.addEventListener("pointerdown", remember, { capture: true });

  const fieldsNow = (): readonly (FieldNow & { readonly element: Element })[] =>
    [...root.querySelectorAll(FIELDS)].flatMap((element) =>
      isDrawn(element)
        ? [
            {
              element,
              ref: refs.of(element),
              label: nameOf(element),
              value: isSecret(element) ? "" : valueOf(element),
              kind: kindOf(element),
              secret: isSecret(element),
              draft: element.closest("[data-draft]") !== null,
              locked: element.matches(":disabled,[readonly]"),
              untouched: left.get(element) ?? null,
            },
          ]
        : [],
    );

  const formNow = (form: string) => root.querySelector(`[data-draft="${CSS.escape(form)}"]`);

  const look = () => {
    refs.forgetGone();
    return printScreen(readScreen(root, refs));
  };

  const point = ({ ref, transaction }: Target): Filled => {
    const found =
      ref === null
        ? [
            ...root.querySelectorAll(
              `[data-record="transaction ${CSS.escape(transaction ?? "")}"]`,
            ),
          ].find(isDrawn)
        : refs.find(ref);
    if (found === undefined) {
      return failed(
        ref === null
          ? "That transaction is not listed on their page. Open a page that lists it first."
          : "That ref is stale: it is no longer on the page. Look again.",
      );
    }
    for (const marked of root.querySelectorAll(`[${MARK}]`)) {
      marked.removeAttribute(MARK);
    }
    found.scrollIntoView({ block: "center", behavior: calm() ? "instant" : "smooth" });
    found.setAttribute(MARK, "");
    Effect.sleep(MARKED_FOR).pipe(
      Effect.andThen(
        Effect.sync(() => {
          found.removeAttribute(MARK);
        }),
      ),
      Effect.runFork,
    );
    return { done: true, why: "It is marked on their screen for a few seconds." };
  };

  const opened = Effect.fnUntraced(function* opened(form: string) {
    const focused = focusedElement();
    yield* host.openForm(form);
    yield* Effect.sync(() => formNow(form) !== null).pipe(
      Effect.repeat({
        until: (isOpen) => isOpen,
        schedule: Schedule.spaced(SETTLES),
        times: TRIES,
      }),
    );
    yield* host.openForm(null);
    yield* Effect.sleep(SETTLES);
    const isOutside = focused instanceof HTMLElement && !root.contains(focused);
    if (isOutside && root.contains(focusedElement())) {
      focused.focus({ preventScroll: true });
    }
    return formNow(form) !== null;
  });

  const fill = Effect.fnUntraced(function* fill({ fields, form }: Fill) {
    if (form !== null && formNow(form) === null) {
      if (host.unsaved()) {
        return failed("They have unsaved edits in another form. Nothing was opened or changed.");
      }
      if (!(yield* opened(form))) {
        return failed("reeve did not open that form on the page they have open.");
      }
    }
    const before = fieldsNow();
    const unsaved = host.unsaved();
    const plan = planFill(before, fields, unsaved);
    if (plan.kind === "refuse") {
      return failed(plan.why);
    }
    const elementOf = new Map(before.map(({ element, ref }) => [ref, element]));
    const steps = plan.steps.flatMap(({ ref, value }) => {
      const element = elementOf.get(ref);
      return element === undefined ? [] : [{ element, value }];
    });
    yield* apply(steps);
    const filled = new Set(steps.map(({ element }) => element));
    const drafts = before.filter(({ draft, element }) => draft && element.isConnected);
    const lost = drafts.filter(
      ({ element, untouched, value }) =>
        !filled.has(element) && value !== "" && value !== untouched && valueOf(element) !== value,
    );
    if (unsaved && lost.length > 0) {
      yield* apply([...drafts.filter(({ element }) => filled.has(element)), ...lost]);
      return failed(`That would have replaced the person's unsaved ${lost[0]?.label}.`);
    }
    for (const { element } of drafts) {
      if (!unsaved || filled.has(element)) {
        left.set(element, valueOf(element));
      }
    }
    return {
      done: true,
      why: `Filled in, not saved: the person checks it and saves. Use look to read the form. Filled in: ${drafts
        .filter(({ element }) => filled.has(element))
        .map(({ label }) => label)
        .join(", ")}`,
    };
  });

  return { look, point, fill };
};
