import { assetUrl, FOREST, KIT_FILES, PARCHMENT } from "./assets.ts";

const GROUPS = [
  { label: "Full logo", prefix: "logo" },
  { label: "Mark", prefix: "mark" },
  { label: "Wordmark", prefix: "wordmark" },
  { label: "App icons", prefix: "icon" },
  { label: "Link preview", prefix: "social" },
  { label: "Color tokens", prefix: "colors" },
];

export const nameOf = (path: string) => path.split("/").at(-1) ?? path;

export const KIT_GROUPS = GROUPS.map(({ label, prefix }) => ({
  label,
  files: KIT_FILES.filter((path) => nameOf(path).startsWith(prefix)),
}));

export const isImage = (path: string) => /\.(?:svg|png)$/u.test(path);

export const tileColor = (path: string) => {
  if (/(?:parchment|logo-dark|social-card)/u.test(path)) {
    return FOREST;
  }

  return path.includes("icon-") ? "#E0DECF" : PARCHMENT;
};

export const sharperFile = (path: string): string | null => {
  const small = /^(?<stem>.*-)(?<size>16|32|64)\.png$/u.exec(path)?.groups;

  return small === undefined ? null : `${small.stem}${Number(small.size) * 2}.png`;
};

export const sharperPreview = (path: string) => {
  const sharper = sharperFile(path);

  return sharper === null ? undefined : `${assetUrl(path)} 1x, ${assetUrl(sharper)} 2x`;
};
