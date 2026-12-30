const keys = new WeakMap<object, number>();

let next = 0;

export const draftKey = (draft: object) => {
  const known = keys.get(draft);

  if (known !== undefined) {
    return `draft-${known}`;
  }

  keys.set(draft, (next += 1));

  return `draft-${next}`;
};
