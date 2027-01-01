import { checkValue, map, unsafe } from "@earendil-works/pi-roam/v1";
import type { JsonValue, Schema } from "@earendil-works/pi-roam/v1";

export const AnyJson = unsafe<JsonValue>({});

export const JsonRecord = map(AnyJson);

export const parsed = <T>(schema: Schema<T>, text: string): T | undefined => {
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- this guard is the boundary that checks a text from outside against the schema.
  const fits = (value: unknown): value is T => checkValue(schema, value) === undefined;
  try {
    const value: unknown = JSON.parse(text);
    return fits(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
