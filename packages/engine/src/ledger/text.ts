export const blankToNull = (text: string | null): string | null => {
  const trimmed = text?.trim() ?? "";

  return trimmed === "" ? null : trimmed;
};
