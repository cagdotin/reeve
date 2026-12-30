import type { ComposerPart, ComposerValue } from "./composer-document";

export const COMPOSER_CLIPBOARD_TYPE = "application/x-coss-composer";

const MAX_CLIPBOARD_LENGTH = 100_000;

const MAX_CLIPBOARD_PARTS = 1000;

const textFieldsOf = (
  entries: readonly (readonly [string, unknown])[],
): ReadonlyMap<string, string> => {
  const fields = new Map<string, string>();

  for (const [key, value] of entries) {
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Clipboard JSON is the I/O boundary, and the landing package has no Effect Schema dependency to decode it with.
    if (typeof value === "string") {
      fields.set(key, value);
    }
  }

  return fields;
};

const tokenOf = (fields: ReadonlyMap<string, string>): ComposerPart | null => {
  const type = fields.get("type");
  const id = fields.get("id");
  const label = fields.get("label");
  const trigger = fields.get("trigger");

  if (
    (type !== "mention" && type !== "action") ||
    id === undefined ||
    label === undefined ||
    trigger === undefined
  ) {
    return null;
  }

  const token: ComposerPart = { type, id, label, trigger };

  for (const key of ["kind", "data", "text"] as const) {
    const value = fields.get(key);

    if (value !== undefined) {
      token[key] = value;
    }
  }

  return token;
};

const partOf = (fields: ReadonlyMap<string, string>): ComposerPart | null => {
  const text = fields.get("text");

  return fields.get("type") === "text" && text !== undefined
    ? { type: "text", text }
    : tokenOf(fields);
};

export const parseComposerClipboard = (raw: string): ComposerValue | null => {
  if (raw === "" || raw.length > MAX_CLIPBOARD_LENGTH) {
    return null;
  }

  try {
    const value: unknown = JSON.parse(raw);

    if (!Array.isArray(value) || value.length > MAX_CLIPBOARD_PARTS) {
      return null;
    }

    const items: readonly unknown[] = value;
    const parts: ComposerPart[] = [];

    for (const item of items) {
      const part = item instanceof Object ? partOf(textFieldsOf(Object.entries(item))) : null;

      if (part === null) {
        return null;
      }

      parts.push(part);
    }

    return parts;
  } catch {
    return null;
  }
};
