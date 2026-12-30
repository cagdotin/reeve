export interface Choosable {
  readonly id: string;
  readonly isDefault: boolean;
}

export interface Choice<T> {
  readonly dashboard: T | undefined;
  readonly missing: boolean;
}

export const chooseDashboard = <T extends Choosable>(
  dashboards: readonly T[],
  asked?: string,
): Choice<T> => {
  const found = dashboards.find(({ id }) => id === asked);

  return {
    dashboard: found ?? dashboards.find(({ isDefault }) => isDefault) ?? dashboards[0],
    missing: asked !== undefined && found === undefined,
  };
};

export const movedBy = (ids: readonly string[], id: string, by: -1 | 1): readonly string[] => {
  const from = ids.indexOf(id);
  const to = from + by;

  return from === -1 || to < 0 || to >= ids.length
    ? ids
    : ids.filter((each) => each !== id).toSpliced(to, 0, id);
};
