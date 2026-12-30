export const filled = <Value extends string | object>(
  value: Value | null | undefined,
): Value | null => (value === undefined || value === null || value === "" ? null : value);
