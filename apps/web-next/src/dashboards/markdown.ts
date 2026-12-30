export interface Span {
  readonly kind: "text" | "strong" | "em" | "code";
  readonly text: string;
}

export interface Keyed<A> {
  readonly key: string;
  readonly value: A;
}

export type Block =
  | {
      readonly kind: "heading";
      readonly large: boolean;
      readonly title: string;
      readonly rest: string;
    }
  | { readonly kind: "list"; readonly ordered: boolean; readonly items: readonly string[] }
  | { readonly kind: "paragraph"; readonly text: string };

export const keyed = <A>(
  values: readonly A[],
  textOf: (value: A) => string,
): readonly Keyed<A>[] => {
  const seen = new Map<string, number>();

  return values.map((value) => {
    const text = textOf(value);
    const count = seen.get(text) ?? 0;

    seen.set(text, count + 1);

    return { value, key: `${count}:${text}` };
  });
};

const SPANS = /(?<span>\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/gu;

const MARKED = [
  { mark: "**", kind: "strong" },
  { mark: "`", kind: "code" },
  { mark: "*", kind: "em" },
] as const;

const spanOf = (part: string): Span => {
  const marked = MARKED.find(
    ({ mark }) => part.length > mark.length * 2 && part.startsWith(mark) && part.endsWith(mark),
  );

  return marked === undefined
    ? { kind: "text", text: part }
    : { kind: marked.kind, text: part.slice(marked.mark.length, -marked.mark.length) };
};

export const spansOf = (text: string): readonly Span[] =>
  text
    .split(SPANS)
    .filter((part) => part !== "")
    .map(spanOf);

const HEADING = /^(?<marks>#{1,6})\s+(?<title>.*)$/u;

const LIST_ITEM = /^\s*(?:[-*]|\d+\.)\s+/u;

const ORDERED = /^\s*\d+\./u;

const blockOf = (block: string): Block => {
  const lines = block.split("\n");
  const [first = "", ...others] = lines;
  const heading = HEADING.exec(first)?.groups;

  if (heading !== undefined) {
    return {
      kind: "heading",
      large: (heading.marks ?? "").length <= 2,
      title: heading.title ?? "",
      rest: others.join(" "),
    };
  }

  return lines.every((line) => LIST_ITEM.test(line))
    ? {
        kind: "list",
        ordered: ORDERED.test(first),
        items: lines.map((line) => line.replace(LIST_ITEM, "")),
      }
    : { kind: "paragraph", text: lines.join(" ") };
};

export const blocksOf = (source: string): readonly Block[] =>
  source
    .trim()
    .split(/\n{2,}/u)
    .map(blockOf);
