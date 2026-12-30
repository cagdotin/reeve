export interface PickerItem {
  readonly value: string;
  readonly label: string;
  readonly depth?: number;
}

export interface PickerGroup {
  readonly value: string;
  readonly items: readonly PickerItem[];
}

export const findItem = (groups: readonly PickerGroup[], text: string) => {
  const wanted = text.trim().toLowerCase();

  if (wanted === "") {
    return;
  }

  return groups.flatMap((group) => group.items).find((item) => item.label.toLowerCase() === wanted);
};
