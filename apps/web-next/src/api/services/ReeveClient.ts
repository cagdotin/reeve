import { Api } from "@reeve/contract/api";
import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

export class ReeveClient extends Context.Service<ReeveClient, HttpApiClient.ForApi<typeof Api>>()(
  "@reeve/web-next/api/services/ReeveClient",
) {
  static readonly layer = Layer.effect(ReeveClient, HttpApiClient.make(Api));
}
