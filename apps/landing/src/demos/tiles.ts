export const TILES = ["insights", "automation", "search", "shortcuts", "history"] as const;

export type TileName = (typeof TILES)[number];
