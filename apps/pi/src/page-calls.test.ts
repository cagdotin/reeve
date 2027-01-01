// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { describe, expect, it } from "vitest";
import { PIECE_BYTES } from "./contract.ts";
import type { CallArgs } from "./contract.ts";
import { PageCalls } from "./page-calls.ts";
import type { LedgerCalls } from "./page-calls.ts";
import { Transfers } from "./transfers.ts";

const echoing = () => {
  const transfers = new Transfers();
  const asked: CallArgs[] = [];
  const pieces: number[] = [];
  const calls: LedgerCalls = {
    // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
    upload: async ({ id, piece }) => {
      pieces.push(piece.length);
      transfers.add(id, piece);
      return null;
    },
    // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
    call: async (args) => {
      asked.push(args);
      const { body, more } = transfers.first(
        transfers.whole(args.upload, args.body) ?? new Uint8Array(),
      );
      return { status: 200, type: args.type, disposition: null, body, rest: more };
    },
    // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
    rest: async ({ id }) => transfers.next(id),
  };
  return { access: calls, asked, pieces };
};

const eventsOf = async (response: Response) => await response.text();

describe("reeve's calls over Pi's connection", () => {
  it("carries bodies larger than one message, both ways", async () => {
    const { access, asked, pieces } = echoing();
    const page = new PageCalls("http://pi.test");
    page.reached(access);
    const body = new Uint8Array(PIECE_BYTES * 2 + 7).map((_, at) => at % 251);

    const answer = await page.fetch("/api/books/b/imports?x=1", {
      method: "POST",
      body,
      headers: { "content-type": "application/octet-stream" },
    });

    expect(new Uint8Array(await answer.arrayBuffer())).toStrictEqual(body);
    expect(pieces).toStrictEqual([PIECE_BYTES, PIECE_BYTES]);
    expect(asked.map(({ path }) => path)).toStrictEqual(["/api/books/b/imports?x=1"]);
  });

  it("waits for the connection instead of failing", async () => {
    const page = new PageCalls("http://pi.test");
    const waiting = page.fetch("/api/books");
    page.reached();
    page.reached(echoing().access);
    const answer = await waiting;
    expect(answer.status).toBe(200);
  });

  it("turns changes into reeve's event stream, and ends it when the server goes away", async () => {
    const page = new PageCalls("http://pi.test");
    const early = await page.fetch("/api/events");
    expect(early.status).toBe(503);
    page.feedIs(true);
    const feed = await page.fetch("/api/events");
    page.changed("my-budget");
    page.feedIs(false);
    expect(await eventsOf(feed)).toBe(
      'event: ping\ndata: \n\nevent: change\ndata: {"book":"my-budget"}\n\n',
    );
  });
});
