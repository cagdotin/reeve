export const present = <T>(value: T | null | undefined, expected = "a value"): T => {
  if (value === null || value === undefined) {
    throw new Error(
      `Expected ${expected}, got nothing. Fix: check what produced it before reading it.`,
    );
  }

  return value;
};

export const unreachable = (value: never): never => {
  throw new Error(
    `Reached a case the types rule out: ${JSON.stringify(value)}. Fix: handle the new case where this switch is.`,
  );
};
