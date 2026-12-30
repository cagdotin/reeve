import type { Html } from "effect/ui/html";

const literally = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

export const splitMatches = (text: string, query: string) => {
  const wanted = query.trim();

  return wanted === ""
    ? [{ part: text, match: false }]
    : text
        .split(new RegExp(`(${literally(wanted)})`, "giu"))
        .map((part, index) => ({ part, match: index % 2 === 1 }));
};

export const Highlighted = <M>(h: Html.H<M>, text: string, query: string, className: string) =>
  splitMatches(text, query).map(({ match, part }, index) =>
    match ? h.mark.key(String(index)).class(className).children(part) : part,
  );
