import { Schema } from "effect";
import { TILES } from "#demos/tiles";

export const IslandNameSchema = Schema.Literals(["screens", "steward", "faq", "theme", ...TILES]);

export type IslandName = typeof IslandNameSchema.Type;

export const ISLAND_NAMES = IslandNameSchema.literals;
