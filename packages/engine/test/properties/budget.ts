import { Effect, Random } from "effect";

export const DEFAULT_RUNS = 75;

export const DEFAULT_SEED = 20_261_102;

const seedSetting = process.env.REEVE_PROPERTY_SEED;

export const SEED =
  seedSetting === "random"
    ? Effect.runSync(Random.nextIntBetween(0, 2 ** 31))
    : Number(seedSetting ?? DEFAULT_SEED);

export const runsOr = (fallback: number) => Number(process.env.REEVE_PROPERTY_RUNS ?? fallback);
