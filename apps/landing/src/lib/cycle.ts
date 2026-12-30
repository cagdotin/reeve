type NonEmpty<T> = readonly [T, ...T[]];

const cycleAt = <T>(items: NonEmpty<T>, index: number): T =>
  items[index % items.length] ?? items[0];

export { cycleAt, type NonEmpty };
