import { Effect } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";
import type { Headers } from "effect/http";
import { invalidRequest } from "./failures.ts";

const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/u;

const SERVED_TO_PROGRAMS = /^\/+(?:api|mcp)(?:[/?;#]|$)/iu;

const PLAIN_PATH = /^[^%\\]*$/u;

const opensPage = (url: string) => {
  const [path = ""] = url.split("?");
  return PLAIN_PATH.test(path) && !SERVED_TO_PROGRAMS.test(path);
};

const followsLinkToPage = (headers: Headers.Headers, url: string) =>
  headers["sec-fetch-mode"] === "navigate" &&
  headers["sec-fetch-dest"] === "document" &&
  opensPage(url);

const comesFromAnotherSite = ({ headers, url }: HttpServerRequest.HttpServerRequest) => {
  const { origin } = headers;
  if (origin !== undefined) {
    return origin !== `http://${headers.host}`;
  }
  const site = headers["sec-fetch-site"];
  return (site === "cross-site" || site === "same-site") && !followsLinkToPage(headers, url);
};

export const OwnPagesOnly = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* ownPagesOnly() {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (!LOOPBACK_HOST.test(request.headers.host ?? "")) {
        return invalidRequest("reeve only answers requests to a loopback address", 403);
      }
      if (comesFromAnotherSite(request)) {
        return invalidRequest("reeve does not answer requests from another website", 403);
      }
      return yield* httpEffect;
    }),
  { global: true },
);
