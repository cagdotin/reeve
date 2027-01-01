export type Where = "shown" | "above" | "below" | "aside";

export interface Line {
  readonly ref: string;
  readonly text: string;
  readonly where: Where;
}

export interface Part {
  readonly name: string;
  readonly lines: readonly Line[];
}

const LINE_MOST = 400;

const ROOM = 14_000;

const REF_ROOM = 8;

const WORDS: Readonly<Record<Where, string>> = {
  shown: "",
  above: " (scrolled out above)",
  below: " (scrolled out below)",
  aside: " (scrolled out sideways)",
};

const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/gu;

export const clean = (text: string) => {
  const line = text.replaceAll(UNPRINTABLE, " ").replaceAll(/\s+/gu, " ").trim();
  return line.length > LINE_MOST ? `${line.slice(0, LINE_MOST)}…` : line;
};

const printed = ({ ref, text, where }: Line) => `[${ref}] ${clean(text)}${WORDS[where]}`;

const keptOf = (parts: readonly Part[], room: number) => {
  const kept = new Set<Line>();
  let left = room;
  const lines = parts.flatMap((part) => part.lines);
  const inView = lines.filter(({ where }) => where === "shown");
  const outOfView = lines.filter(({ where }) => where !== "shown");
  for (const line of [...inView, ...outOfView]) {
    left -= clean(line.text).length + REF_ROOM + WORDS[line.where].length;
    if (left < 0) {
      break;
    }
    kept.add(line);
  }
  return kept;
};

export const printScreen = (parts: readonly Part[], room = ROOM) => {
  const kept = keptOf(parts, room);
  return parts
    .filter(({ lines }) => lines.length > 0)
    .flatMap(({ lines, name }) => {
      const own = lines.filter((line) => kept.has(line));
      const cut = lines.length - own.length;
      return [
        `== ${clean(name)} ==`,
        ...own.map(printed),
        ...(cut === 0 ? [] : [`(cut: ${cut} more lines. Scroll there with point, or use read.)`]),
      ];
    })
    .join("\n");
};
