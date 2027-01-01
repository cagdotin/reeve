import { Effect, Random, Schema } from "effect";
import { Query } from "effect/ui";
import { nextFrame } from "#shell/services/next-frame";
import { Look } from "#theme/services/Look";
import { DiagramFailed } from "../services/DiagramFailed.ts";

const readTokens = Effect.gen(function* readTokens() {
  const { token } = yield* Look;
  return yield* Effect.all({
    font: token("--face-sans"),
    background: token("--background"),
    primaryColor: token("--card"),
    primaryTextColor: token("--foreground"),
    primaryBorderColor: token("--ink"),
    secondaryColor: token("--muted"),
    tertiaryColor: token("--muted"),
    lineColor: token("--muted-foreground"),
    edgeLabelBackground: token("--background"),
  });
});

const failed = (cause: unknown) => new DiagramFailed({ cause });

const loadMermaid = Effect.tryPromise({ try: () => import("mermaid"), catch: failed });

export class DrawDiagram extends Query.Service<DrawDiagram>()("docs/DrawDiagram", {
  args: {
    chart: Schema.String,
    theme: Schema.Literals(["light", "dark"]),
    revision: Schema.Finite,
  },
  success: Schema.String,
  error: DiagramFailed,
  staleTime: "Infinity",
}) {
  static readonly layerBrowser = this.toLayer(({ chart, theme }) =>
    Effect.gen(function* drawDiagram() {
      const { default: mermaid } = yield* loadMermaid;
      const id = `mermaid-${Math.abs(yield* Random.nextInt)}`;
      yield* nextFrame;
      const { font, ...colors } = yield* readTokens;
      const { svg } = yield* Effect.tryPromise({
        try: () => {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "base",
            fontFamily: font,
            themeVariables: { darkMode: theme === "dark", ...colors },
          });
          return mermaid.render(id, chart);
        },
        catch: failed,
      });
      return svg;
    }),
  );
}
