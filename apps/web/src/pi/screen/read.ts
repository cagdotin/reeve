import type { Line, Part, Where } from "./print.ts";
import { chartWords, FIELDS, fieldWords, isDrawn, textOf } from "./names.ts";
import type { Refs } from "./refs.ts";

const POPUP =
  "[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[data-slot=select-popup],[data-slot=autocomplete-popup]";

const ROW = "[data-slot=table-row],[data-slot=table-header],tr,[role=row],li";

const PRESSED = "button,a[href],[role=button],[role=tab],[role=radio]";

const HEADING = "h1,h2,h3,h4,h5,h6,[role=heading]";

const NOTICE = "[role=status],[role=alert]";

const INSIDE = [POPUP, ROW, PRESSED, HEADING, NOTICE, FIELDS, "[data-slot=chart]", "p", "dt"].join(
  ",",
);

const SHORT = 72;

interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

const inner = (a: Box, b: Box): Box => ({
  top: Math.max(a.top, b.top),
  bottom: Math.min(a.bottom, b.bottom),
  left: Math.max(a.left, b.left),
  right: Math.min(a.right, b.right),
});

const whereIn = (clip: Box, element: Element): Where => {
  const { bottom, left, right, top } = element.getBoundingClientRect();
  if (bottom <= clip.top) {
    return "above";
  }
  if (top >= clip.bottom) {
    return "below";
  }
  return right <= clip.left || left >= clip.right ? "aside" : "shown";
};

const clips = (element: Element) =>
  /auto|scroll|hidden|clip/u.test(getComputedStyle(element).overflow);

const stateOf = (element: Element) =>
  ["aria-pressed", "aria-selected", "aria-checked", "aria-current"].some((name) =>
    ["true", "page"].includes(element.getAttribute(name) ?? ""),
  )
    ? " (on)"
    : "";

const pressedWords = (element: Element) => {
  const href = element.getAttribute("href");
  const words = JSON.stringify(textOf(element));
  const off = element.matches(":disabled") ? " (off)" : "";
  return href === null ? `button ${words}${stateOf(element)}${off}` : `link ${words} to ${href}`;
};

const cellsOf = (row: Element): readonly string[] =>
  [...row.children].flatMap((cell) => {
    const isGone = getComputedStyle(cell).display === "none";
    return isGone || cell.matches("[aria-hidden=true]") || cell.matches("[role=checkbox]")
      ? []
      : [textOf(cell)];
  });

const rowWords = (row: Element) => {
  const record = row instanceof HTMLElement ? row.dataset.record : undefined;
  const isPicked = row.querySelector(":scope > [role=checkbox][aria-checked=true]") !== null;
  const words = row.matches("li") ? textOf(row) : cellsOf(row).join(" | ");
  const kind = row.matches("[data-slot=table-header]") ? "columns" : "row";
  return `${kind}: ${words}${isPicked ? " (selected)" : ""}${record === undefined ? "" : ` (${record})`}`;
};

const noticeWords = (notice: Element) =>
  `${notice.matches("[role=alert]") ? "alert" : "notice"}: ${textOf(notice)}`;

const WORDS: readonly (readonly [string, (element: Element) => string])[] = [
  [FIELDS, fieldWords],
  ["[data-slot=chart]", chartWords],
  [ROW, rowWords],
  [HEADING, (heading) => `# ${textOf(heading)}`],
  [PRESSED, pressedWords],
  [NOTICE, noticeWords],
  ["p", textOf],
];

const isFigure = (element: Element) => element.querySelector(":scope > dt") !== null;

const wordsFor = (element: Element): string | null => {
  const known = WORDS.find(([selector]) => element.matches(selector));
  if (known !== undefined) {
    const isWide = element.matches(PRESSED) && element.querySelector(INSIDE) !== null;
    return isWide ? null : known[1](element);
  }
  const isOne =
    isFigure(element) ||
    (element.querySelector(INSIDE) === null &&
      (element.childElementCount === 0 || element.getBoundingClientRect().height <= SHORT));
  return isOne ? textOf(element) : null;
};

const partOf = (element: Element): string | null => {
  if (element.matches(POPUP)) {
    return `open ${element.getAttribute("role") ?? "list"}`;
  }
  if (element.matches("[data-slot=pane-page]")) {
    return "page";
  }
  return element.matches("[data-slot=pane]") ? "side pane" : null;
};

const ORDER = ["open", "side pane", "page", "bars"];

const placeOf = (name: string) => ORDER.findIndex((start) => name.startsWith(start));

export const readScreen = (root: Element, refs: Refs): readonly Part[] => {
  const parts = new Map<string, Line[]>();
  const say = (part: string, element: Element, clip: Box, text: string) => {
    if (text !== "" && text !== "row: ") {
      const lines = parts.get(part) ?? [];
      lines.push({ ref: refs.of(element), text, where: whereIn(clip, element) });
      parts.set(part, lines);
    }
  };

  const walk = (element: Element, clip: Box, within: string) => {
    if (element.getAttribute("aria-hidden") === "true" || !isDrawn(element)) {
      return;
    }
    const own = partOf(element);
    const part = own ?? within;
    if (element.matches("[data-secret]")) {
      say(part, element, clip, "a secret, not read");
      return;
    }
    const words = own === null ? wordsFor(element) : null;
    if (words !== null) {
      say(part, element, clip, words);
      return;
    }
    const room = clips(element) ? inner(clip, element.getBoundingClientRect()) : clip;
    for (const node of element.childNodes) {
      if (node instanceof Element) {
        walk(node, room, part);
      } else if (node instanceof Text && !element.matches("label")) {
        say(part, element, clip, node.data.trim());
      }
    }
  };

  walk(root, root.getBoundingClientRect(), "bars and sidebar");
  return [...parts]
    .map(([name, lines]) => ({ name, lines }))
    .toSorted((a, b) => placeOf(a.name) - placeOf(b.name));
};
