import { Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { document } from "virtual:effect/ui/document";
import { renderPage } from "#page/render";

export default HttpRouter.add(
  "GET",
  "/",
  Effect.map(renderPage(), (page) =>
    HttpServerResponse.text(document(page), {
      status: page.failures.length === 0 ? 200 : 500,
      contentType: "text/html",
    }),
  ),
);

export const prerender = ["/"];
