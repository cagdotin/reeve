import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Desktop } from "#desktop/services/Desktop";
import { ON_ITS_OWN } from "#host/components/HostFeatures";
import { Host } from "#host/services/Host";
import { reeveIn } from "./mount.ts";

reeveIn({
  features: ON_ITS_OWN,
  http: FetchHttpClient.layer,
  desktop: Desktop.layerBrowser,
  host: Host.layerNone,
}).pipe(Layer.launch, Effect.runFork);
