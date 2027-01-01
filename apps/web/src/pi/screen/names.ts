import { Schema } from "effect";
import { treeOf } from "@reeve/ui/tree";

export const FIELDS =
  "input:not([type=hidden]),textarea,select,[role=checkbox],[role=switch],[role=combobox]:not(input)";

const SECRET_WORDS = /password|passcode|secret|private key|\bpin\b|\btan\b/iu;

const FiguresSchema = Schema.fromJsonString(
  Schema.Struct({
    slots: Schema.Finite,
    series: Schema.Array(
      Schema.Struct({ label: Schema.String, points: Schema.Array(Schema.String) }),
    ),
  }),
);

const readFigures = Schema.decodeUnknownSync(FiguresSchema);

const hasNoBox = (element: Element) => getComputedStyle(element).display === "contents";

export const isDrawn = (element: Element) =>
  element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || hasNoBox(element);

const isSkipped = (element: Element) =>
  element.getAttribute("aria-hidden") === "true" || element instanceof SVGElement;

const joinsWith = (element: Element) =>
  /flex|grid/u.test(getComputedStyle(element).display) ? " · " : " ";

const wordsIn = (element: Element): string =>
  [...element.childNodes]
    .flatMap((node) => {
      const plain = node instanceof Text ? node.data.trim() : "";
      const words = node instanceof Element ? textOf(node) : plain;
      return words === "" ? [] : [words];
    })
    .join(joinsWith(element));

export const nameOf = (element: Element): string => {
  const given = element.getAttribute("aria-label");
  if (given !== null) {
    return given;
  }
  const { id } = element;
  const label = id === "" ? null : treeOf(element).querySelector(`label[for="${CSS.escape(id)}"]`);
  const around = label ?? element.closest("label");
  return around === null
    ? (element.getAttribute("placeholder") ?? element.getAttribute("title") ?? "")
    : around.textContent.trim();
};

export const isSecret = (element: Element) =>
  element.matches(
    "[type=password],[type=file],[autocomplete*=password],[autocomplete*=one-time]",
  ) ||
  element.closest("[data-secret]") !== null ||
  SECRET_WORDS.test(nameOf(element));

const isOn = (element: Element) => element.getAttribute("aria-checked") === "true";

export const valueOf = (element: Element): string => {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value;
  }
  return element.matches("[role=checkbox],[role=switch]")
    ? { true: "yes", false: "no" }[`${isOn(element)}`]
    : element.textContent.trim();
};

export const fieldWords = (element: Element) => {
  const name = JSON.stringify(nameOf(element));
  if (isSecret(element)) {
    return `field ${name}: a secret, not read`;
  }
  const kind = element.closest("[data-draft]") === null ? "control" : "field";
  return `${kind} ${name} = ${JSON.stringify(valueOf(element))}`;
};

export const chartWords = (element: Element): string => {
  const given = element instanceof HTMLElement ? element.dataset.figures : undefined;
  const name = JSON.stringify(element.querySelector("[aria-label]")?.getAttribute("aria-label"));
  if (given === undefined) {
    return `chart ${name}, its values are not on the page as text`;
  }
  const { series, slots } = readFigures(given);
  const lines = series.map(({ label, points }) => `${label}: ${points.join(", ")}`);
  return `chart ${name}, ${slots} places. ${lines.join(". ")}`;
};

export const textOf = (element: Element): string => {
  if (isSkipped(element) || !isDrawn(element)) {
    return "";
  }
  if (element.closest("[data-secret]") !== null) {
    return "a secret, not read";
  }
  if (element.matches(FIELDS)) {
    return element.matches("[role=checkbox]") && !isOn(element) ? "" : fieldWords(element);
  }
  if (element.matches("[data-slot=chart]")) {
    return chartWords(element);
  }
  const label = element.getAttribute("aria-label");
  const words = wordsIn(element);
  if (label === null || words.includes(label)) {
    return words;
  }
  return words === "" || label.includes(words) ? label : `${label}: ${words}`;
};
