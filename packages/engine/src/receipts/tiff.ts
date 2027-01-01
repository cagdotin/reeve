const FIRST_DIRECTORY_AT = 4;

const ENTRY_BYTES = 12;

const SHORT = 3;

const SUBFILE_TYPE = 254;

const PAGE_SUBFILES = new Set([0, 2]);

const PIXEL_BLOCKS = [
  { offsets: 273, sizes: 279 },
  { offsets: 324, sizes: 325 },
] as const;

interface Directory {
  readonly numbers: (tag: number) => readonly number[];
  readonly next: number;
}

const reader = (bytes: Buffer) => {
  const isLittle = bytes.toString("latin1", 0, 2) === "II";
  const inside = (at: number, length: number) => {
    if (at + length > bytes.length) {
      throw new RangeError(`${at + length} is past the end`);
    }
    return at;
  };
  const short = (at: number) =>
    isLittle ? bytes.readUInt16LE(inside(at, 2)) : bytes.readUInt16BE(inside(at, 2));
  const long = (at: number) =>
    isLittle ? bytes.readUInt32LE(inside(at, 4)) : bytes.readUInt32BE(inside(at, 4));
  const numbersOf = (entry: number): readonly number[] => {
    const [read, size] = short(entry + 2) === SHORT ? [short, 2] : [long, 4];
    const count = long(entry + 4);
    const start = count * size <= 4 ? entry + 8 : long(entry + 8);
    inside(start, count * size);
    return Array.from({ length: count }, (_, index) => read(start + index * size));
  };
  const directory = (at: number): Directory => {
    const entries = new Map<number, number>();
    const end = at + 2 + short(at) * ENTRY_BYTES;
    for (let entry = at + 2; entry < end; entry += ENTRY_BYTES) {
      entries.set(short(entry), entry);
    }
    return {
      numbers: (tag) => {
        const entry = entries.get(tag);
        return entry === undefined ? [] : numbersOf(entry);
      },
      next: long(end),
    };
  };
  return { inside, long, directory };
};

const countPages = (bytes: Buffer): number => {
  const { inside, long, directory } = reader(bytes);
  const seen = new Set<number>();
  let pages = 0;
  let at = long(FIRST_DIRECTORY_AT);
  while (at !== 0 && !seen.has(at)) {
    seen.add(at);
    const { numbers, next } = directory(at);
    for (const { offsets, sizes } of PIXEL_BLOCKS) {
      const lengths = numbers(sizes);
      for (const [index, offset] of numbers(offsets).entries()) {
        inside(offset, lengths[index] ?? 1);
      }
    }
    pages += PAGE_SUBFILES.has(numbers(SUBFILE_TYPE)[0] ?? 0) ? 1 : 0;
    at = next;
  }
  return pages;
};

export const tiffPages = (bytes: Buffer): number | "damaged" => {
  try {
    return countPages(bytes);
  } catch (error) {
    if (error instanceof RangeError) {
      return "damaged";
    }
    throw error;
  }
};
