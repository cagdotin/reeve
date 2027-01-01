import { Stream } from "effect";
import { Mount } from "effect/ui";
import { focusedElement } from "@reeve/ui/tree";
import { answerKeys } from "#shell/services/listen";

const nextIndex = (key: string, index: number, last: number): number | undefined =>
  new Map([
    ["Home", 0],
    ["End", last],
    ["ArrowDown", Math.min(index + 1, last)],
    ["ArrowUp", Math.max(index - 1, 0)],
  ]).get(key);

const rove = (panel: HTMLElement) => (event: KeyboardEvent) => {
  const rows = [...panel.querySelectorAll<HTMLElement>("[data-facet-row]")];
  const active = focusedElement();
  const index = active instanceof HTMLElement ? rows.indexOf(active) : -1;
  const next = nextIndex(event.key, index, rows.length - 1);
  if (next !== undefined && (index !== -1 || event.key === "ArrowDown")) {
    event.preventDefault();
    rows[next]?.focus();
  }
};

export const RoveRows = Mount.makeStream("RoveRows", {}, (panel: HTMLElement) =>
  Stream.fromEffectDrain(answerKeys(panel, rove(panel))),
);
