import { DateTime } from "effect";

export const nowMillis = (): number => DateTime.toEpochMillis(DateTime.nowUnsafe());

export const nowDate = (): Date => DateTime.toDate(DateTime.nowUnsafe());

export const isoOfMillis = (millis: number): string =>
  DateTime.formatIso(DateTime.makeUnsafe(millis));
