import { Effect, Random, Schema } from "effect";
import { Query } from "effect/ui";
import { nextFrame } from "#shell/services/next-frame";
import { DiagramFailed } from "../services/DiagramFailed.ts";

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const variables = (theme: "light" | "dark") => ({
  darkMode: theme === "dark",
  background: token("--background"),
  primaryColor: token("--card"),
  primaryTextColor: token("--foreground"),
  primaryBorderColor: token("--ink"),
  secondaryColor: token("--muted"),
  tertiaryColor: token("--muted"),
  lineColor: token("--muted-foreground"),
  edgeLabelBackground: token("--background"),
});

const failed = (cause: unknown) => new DiagramFailed({ cause });

const loadMermaid = Effect.tryPromise({ try: () => import("mermaid"), catch: failed });

export class DrawDiagram extends Query.Service<DrawDiagram>()("docs/DrawDiagram", {
  args: { chart: Schema.String, theme: Schema.Literals(["light", "dark"]) },
  success: Schema.String,
  error: DiagramFailed,
  staleTime: "Infinity",
}) {
  static readonly layerBrowser = this.toLayer(({ chart, theme }) =>
    Effect.gen(function* drawDiagram() {
      const { default: mermaid } = yield* loadMermaid;
      const id = `mermaid-${Math.abs(yield* Random.nextInt)}`;

      yield* nextFrame;

      const { svg } = yield* Effect.tryPromise({
        try: () => {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "base",
            fontFamily: "Geist Variable, sans-serif",
            themeVariables: variables(theme),
          });

          return mermaid.render(id, chart);
        },
        catch: failed,
      });

      return svg;
    }),
  );
}
