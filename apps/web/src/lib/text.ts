export const nonEmpty = (text: string | null | undefined): string | undefined =>
  text === null || text === "" ? undefined : text;
