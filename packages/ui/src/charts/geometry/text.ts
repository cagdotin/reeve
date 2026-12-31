export const LABEL_SIZE = 11;

const GEIST_WIDTHS: readonly (readonly [number, string])[] = [
  [19, "'.,·!"],
  [25, " `ij|()Il:;"],
  [37, '"[]1rt{}f'],
  [44, "-*^\\#/"],
  [54, "7s~<=>ZvyzTac+?_eo…"],
  [59, "LYhnu¥69Fgkx–8EJbdpqß"],
  [64, "3X£24&5$KSP0ARV"],
  [70, "BDUCGHQ€NO"],
  [83, "%wMm"],
  [93, "@—W"],
];

const OTHER_WIDTH = 60;

const widths = new Map(
  GEIST_WIDTHS.flatMap(([width, letters]) => Array.from(letters, (letter) => [letter, width])),
);

export const textWidth = (text: string, size = LABEL_SIZE) => {
  let total = 0;

  for (const letter of text) {
    total += widths.get(letter) ?? OTHER_WIDTH;
  }

  return (total / 100) * size;
};

export const shorten = (text: string, width: number) => {
  if (textWidth(text) <= width) {
    return text;
  }

  let length = text.length - 1;

  while (length > 1 && textWidth(`${text.slice(0, length)}…`) > width) {
    length -= 1;
  }

  return `${text.slice(0, length).trimEnd()}…`;
};

export const wrapped = (text: string, width: number, most: number): readonly string[] => {
  const lines: string[] = [];
  let line = "";

  for (const word of text.split(" ")) {
    const longer = line === "" ? word : `${line} ${word}`;

    if (line !== "" && textWidth(longer) > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }

  const all = [...lines, line];
  const kept = all.length > most ? [...all.slice(0, most - 1), all.slice(most - 1).join(" ")] : all;

  return kept.map((each) => shorten(each, width));
};

export interface Placed {
  readonly at: number;
  readonly size: number;
}

export const thinned = <Label extends Placed>(
  labels: readonly Label[],
  end: number,
  gap: number,
): readonly Label[] => {
  const shown: Label[] = [];
  let limit = end;

  for (const label of labels.toReversed()) {
    const half = label.size / 2;

    const at =
      shown.length === 0 && label === labels.at(-1) ? Math.min(label.at, end - half) : label.at;

    if (at - half >= 0 && at + half <= limit) {
      shown.push({ ...label, at });
      limit = at - half - gap;
    }
  }

  return shown.toReversed();
};
