import { Effect } from "effect";
import { HtmlServer } from "effect/ui/html";
import { Island } from "#islands/Island";
import { ISLAND_NAMES } from "#islands/names";
import { fillIslands } from "#page/island-slot";
import { Page } from "#page/Page";

export const renderPage = Effect.fn("Landing.renderPage")(function* renderPage() {
  const page = yield* HtmlServer.renderToHtml(Page, {});

  const islands = yield* Effect.all(
    ISLAND_NAMES.map((name) =>
      Effect.map(HtmlServer.renderToHtml(Island, { name }, { key: name }), (island) => ({
        ...island,
        name,
      })),
    ),
  );

  return {
    ...page,
    html: fillIslands(page.html, new Map(islands.map(({ html, name }) => [name, html]))),
    state: Object.fromEntries(islands.map(({ name, state }) => [name, state])),
    failures: [page, ...islands].flatMap(({ failures }) => failures),
  };
});
