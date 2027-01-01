import type { Toast } from "#toasts/services/Notify";

export const PHOTO_TYPES = ["image/*", ".heic", ".heif", "application/pdf"];

export const fileKey = ({ lastModified, name, size }: File) => `${name} ${size} ${lastModified}`;

export const withFiles = (files: readonly File[], chosen: readonly File[]): readonly File[] => [
  ...new Map([...files, ...chosen].map((file) => [fileKey(file), file])).values(),
];

interface Refusal {
  readonly name: string;
  readonly reason: string;
}

const named = ({ name, reason }: Refusal) =>
  reason.startsWith(name) ? reason : `${name}: ${reason}`;

export const refusalToast = (refusals: readonly Refusal[]): Toast | null => {
  const [first, ...others] = refusals;
  if (first === undefined) {
    return null;
  }
  return others.length === 0
    ? { type: "error", title: `${first.name} was not attached`, description: first.reason }
    : {
        type: "error",
        title: `${refusals.length} files were not attached`,
        description: refusals.map(named).join("\n"),
      };
};
