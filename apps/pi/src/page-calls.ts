// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { BACKGROUND_CONTEXT, uuidv7, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { Access } from "@earendil-works/pi-roam/v1/web";
import { PIECE_BYTES } from "./contract.ts";
import type { LedgerKind } from "./contract.ts";

export type LedgerAccess = Access<typeof LedgerKind.contract, "read">;

export type LedgerCalls = Pick<LedgerAccess, "call" | "upload" | "rest">;

const WITHOUT_BODY = new Set([204, 205, 304]);

const SSE = { headers: { "content-type": "text/event-stream" } };

const piecesOf = (body: Uint8Array) =>
  Array.from({ length: Math.ceil(body.length / PIECE_BYTES) }, (_, at) =>
    body.slice(at * PIECE_BYTES, (at + 1) * PIECE_BYTES),
  );

export class PageCalls {
  #access = Promise.withResolvers<LedgerCalls>();
  #reached = false;
  readonly #feeds = new Set<ReadableStreamDefaultController<Uint8Array>>();
  #live = false;
  readonly #text = new TextEncoder();
  readonly #origin: string;

  constructor(origin: string) {
    this.#origin = origin;
  }

  reached(access?: LedgerCalls) {
    if (this.#reached) {
      this.#access = Promise.withResolvers();
    }
    this.#reached = access !== undefined;
    if (access !== undefined) {
      this.#access.resolve(access);
    }
  }

  feedIs(live: boolean) {
    this.#live = live;
    if (!live) {
      for (const feed of this.#feeds) {
        feed.close();
      }
      this.#feeds.clear();
    }
  }

  changed(book: string) {
    this.#tell("change", JSON.stringify({ book }));
  }

  readonly fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(
      input instanceof Request ? input : new URL(input, this.#origin),
      init,
    );
    const { pathname, search } = new URL(request.url);
    if (pathname === "/api/events") {
      return this.#events(request.signal);
    }
    const access = await this.#access.promise;
    const ctx = withAbortSignal(request.signal, BACKGROUND_CONTEXT);
    const body = new Uint8Array(await request.arrayBuffer());
    const pieces = piecesOf(body);
    const upload = pieces.length > 1 ? uuidv7() : null;
    const last = pieces.pop() ?? null;
    if (upload !== null) {
      for (const piece of pieces) {
        // oxlint-disable-next-line no-await-in-loop -- the server joins the pieces in the order they arrive.
        await access.upload({ id: upload, piece }, ctx);
      }
    }
    const answer = await access.call(
      {
        method: request.method,
        path: `${pathname}${search}`,
        type: request.headers.get("content-type"),
        body: last,
        upload,
      },
      ctx,
    );
    const parts = [answer.body];
    let { rest } = answer;
    while (rest !== null) {
      // oxlint-disable-next-line no-await-in-loop -- each answer names the piece after it.
      const next = await access.rest({ id: rest }, ctx);
      parts.push(next.body);
      rest = next.more;
    }
    const headers = new Headers();
    if (answer.type !== null) {
      headers.set("content-type", answer.type);
    }
    if (answer.disposition !== null) {
      headers.set("content-disposition", answer.disposition);
    }
    return new Response(
      WITHOUT_BODY.has(answer.status) ? null : new Blob(parts.map((part) => new Uint8Array(part))),
      { status: answer.status, headers },
    );
  };

  #events(signal: AbortSignal) {
    if (!this.#live) {
      return new Response(null, { status: 503 });
    }
    let feed: ReadableStreamDefaultController<Uint8Array> | undefined;
    const end = () => {
      if (feed !== undefined) {
        this.#feeds.delete(feed);
      }
    };
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        feed = controller;
        this.#feeds.add(controller);
        controller.enqueue(this.#message("ping", ""));
      },
      cancel: end,
    });
    signal.addEventListener("abort", end, { once: true });
    return new Response(stream, SSE);
  }

  #message(event: string, data: string) {
    return this.#text.encode(`event: ${event}\ndata: ${data}\n\n`);
  }

  #tell(event: string, data: string) {
    for (const feed of this.#feeds) {
      feed.enqueue(this.#message(event, data));
    }
  }
}
