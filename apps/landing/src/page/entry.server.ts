import { Layer } from "effect";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";
import { LandingPage } from "./landing-page.ts";
import { PageRoute } from "./routes.ts";
import { CopyText } from "@reeve/web/copy-text";
import { SwitchTheme } from "./switch-theme.ts";

export const prerender = ["/"];

export default layerHttp(LandingPage, {
  routes: PageRoute,
  base: import.meta.env.BASE_URL,
  document,
}).pipe(Layer.provide([CopyText.layerBrowser, SwitchTheme.layerBrowser]));
