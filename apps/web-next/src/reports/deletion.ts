export interface Placement {
  readonly id: string;
  readonly pageName: string;
  readonly title: string;
}

export const deletionNotice = (
  placements: readonly Placement[] | null,
  failed: boolean,
): string => {
  if (failed) {
    return "Could not complete deletion. Review usage again and retry.";
  }

  return placements === null
    ? "Loading report usage..."
    : `The report and its ${placements.length} linked widgets will be deleted.`;
};
