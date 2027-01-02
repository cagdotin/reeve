import { Context, Effect, Layer, Stream } from "effect";
import type { PageView, ShellView } from "../view.ts";

export interface Marks {
  readonly ids: readonly string[];
}

interface HostService {
  readonly offerFoot: (place: HTMLElement) => Effect.Effect<void>;
  readonly withdrawFoot: (place: HTMLElement) => Effect.Effect<void>;
  readonly ask: (text: string | null) => Effect.Effect<void>;
  readonly tellPage: (view: PageView) => Effect.Effect<void>;
  readonly startOver: Effect.Effect<void>;
  readonly tellShell: (view: ShellView) => Effect.Effect<void>;
  readonly marks: Stream.Stream<Marks>;
  readonly forms: Stream.Stream<string | null>;
}

const unheard = () => Effect.void;

export class Host extends Context.Service<Host, HostService>()("@reeve/web/host/services/Host") {
  static readonly layerNone = Layer.succeed(Host, {
    offerFoot: unheard,
    withdrawFoot: unheard,
    ask: unheard,
    tellPage: unheard,
    startOver: Effect.void,
    tellShell: unheard,
    marks: Stream.empty,
    forms: Stream.empty,
  });
}
