import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { Gallery } from "./Gallery.ts";

const root = document.querySelector<HTMLElement>("#root");

if (root !== null) {
  BrowserHost.mount(Gallery, {}, root).pipe(Layer.launch, Effect.runFork);
}
