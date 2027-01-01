import { Schema } from "effect";
import type { Plugin } from "vite";

const STAGE_STYLES = "src/pi/pi.css";

const WIDTH = /@media (?<not>not all and )?\((?<query>width[^)]*)\)\{/gu;

const WIDTH_LEFT = /@media[^{]*width[^{]*\{/u;

export class WidthQueryLeft extends Schema.TaggedError<
  WidthQueryLeft,
  { readonly brand: unique symbol }
>()("WidthQueryLeft", { query: Schema.String }) {
  override get message() {
    return `The Pi styles still ask the window for its width in \`${this.query}\`. Fix: teach toStage in apps/web/pi/css-in-stage.ts this form.`;
  }
}

export const toStage = (css: string) => {
  const staged = css
    .replaceAll(WIDTH, (_all, not: string | undefined, query: string) =>
      not === undefined ? `@container reeve (${query}){` : `@container reeve not (${query}){`,
    )
    .replaceAll(":root,:host{", ".reeve{")
    .replaceAll(":root{", ".reeve{")
    .replaceAll(/-webkit-app-region:[a-z-]+;?/gu, "");
  const left = WIDTH_LEFT.exec(staged);
  if (left !== null) {
    throw new WidthQueryLeft({ query: left[0] });
  }
  return staged;
};

export const inStage = (): Plugin => ({
  name: "reeve-css-in-stage",
  enforce: "post",
  transform: {
    filter: { id: /pi\.css\?inline$/u },
    handler: (code, id) => (id.includes(STAGE_STYLES) ? { code: toStage(code), map: null } : null),
  },
});
