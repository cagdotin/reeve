export const beforeWhenMoved = (
  ids: readonly string[],
  id: string,
  by: -1 | 1,
): string | null | undefined => {
  const from = ids.indexOf(id);
  const others = ids.filter((each) => each !== id);
  const to = from + by;
  return from === -1 || to < 0 ? undefined : (others[to] ?? null);
};
