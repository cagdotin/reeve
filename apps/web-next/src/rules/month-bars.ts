export const barHeights = (counts: readonly number[], tallest: number): readonly number[] => {
  const most = Math.max(1, ...counts);

  return counts.map((count) => (count === 0 ? 1 : Math.max(2, (count / most) * tallest)));
};
