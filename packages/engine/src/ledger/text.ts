type Text = string | null | undefined;

export const blankToNull = (text: Text): string | null => {
  const trimmed = text?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

export const givenText = (text: Text): string | null | undefined =>
  text === undefined ? undefined : blankToNull(text);

export const foldedName = (name: string): string =>
  name.trim().normalize("NFC").toUpperCase().toLowerCase();
