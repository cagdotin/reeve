import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Desktop } from "#desktop/services/Desktop";
import { IN_THE_DEMO } from "#host/components/HostFeatures";
import { Host } from "#host/services/Host";
import { reeveIn } from "./mount.ts";

interface DemoOptions {
  readonly fetch: typeof globalThis.fetch;
  readonly startOver: Effect.Effect<void>;
}

const hostOf = (startOver: DemoOptions["startOver"]) =>
  Layer.effect(Host, Host.pipe(Effect.map((host) => ({ ...host, startOver })))).pipe(
    Layer.provide(Host.layerNone),
  );

export const demoOver = ({ fetch, startOver }: DemoOptions) =>
  reeveIn({
    features: IN_THE_DEMO,
    http: FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fetch))),
    desktop: Desktop.layerNone,
    host: hostOf(startOver),
  });
