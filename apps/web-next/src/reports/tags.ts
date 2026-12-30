import type { Tag } from "@reeve/contract/catalog";

export const NO_COLOR = "#66635d";

export const SWATCHES = [
  "#262626",
  "#c9603f",
  "#4a5bc0",
  "#2a8d6a",
  "#b9791a",
  "#b8527f",
  "#6f7a1a",
  "#6a55b5",
  NO_COLOR,
];

export const matchingTags = (tags: readonly Tag[], query: string): readonly Tag[] => {
  const wanted = query.trim().toLowerCase();

  return tags.filter(({ description, tag }) =>
    `${tag} ${description ?? ""}`.toLowerCase().includes(wanted),
  );
};

export interface TagDraft {
  readonly name: string;
  readonly color: string | null;
  readonly description: string;
  readonly hidden: boolean;
}

export const tagDraftOf = (tag: Tag | null): TagDraft => ({
  name: tag?.tag ?? "",
  color: tag?.color ?? null,
  description: tag?.description ?? "",
  hidden: tag?.hidden ?? false,
});

export const tagName = (text: string): string => text.trim().replace(/^#/u, "");

const fieldsOf = ({ color, description }: TagDraft) => ({
  color,
  description: description.trim() === "" ? null : description.trim(),
});

export const newTag = (draft: TagDraft) => ({ tag: tagName(draft.name), ...fieldsOf(draft) });

export const tagChange = (tag: Tag, draft: TagDraft) => {
  const name = tagName(draft.name);

  return {
    ...(name !== tag.tag && { tag: name }),
    ...fieldsOf(draft),
    hidden: draft.hidden,
  };
};
