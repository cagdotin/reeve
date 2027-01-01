// @effect-diagnostics asyncFunction:off globalFetch:off -- Pi's members and hooks are promises, and the plugin holds no Effect runtime.
import { obj, str } from "@earendil-works/pi-roam/v1";
import { parsed } from "./parsed.ts";

const CHANGE = /^event: ?change$/mu;

const DATA = /^data: ?(?<data>.*)$/mu;

export const BookChange = obj({ book: str() });

const bookOf = (message: string): string | undefined => {
  const data = CHANGE.test(message) ? DATA.exec(message)?.groups?.data : undefined;
  return data === undefined ? undefined : parsed(BookChange, data)?.book;
};

export const openFeed = async (url: string, signal: AbortSignal | null) => {
  const { ok, status, body } = await fetch(`${url}/api/events`, { signal });
  if (!ok || body === null) {
    throw new Error(`cagin.reeve: reeve's change feed answered ${status}`);
  }
  return body.pipeThrough(new TextDecoderStream());
};

// oxlint-disable-next-line func-style -- an arrow function cannot be a generator.
export async function* changedBooks(feed: ReadableStream<string>) {
  let text = "";
  for await (const chunk of feed) {
    const messages = (text + chunk).split("\n\n");
    text = messages.pop() ?? "";
    for (const message of messages) {
      const book = bookOf(message);
      if (book !== undefined) {
        yield book;
      }
    }
  }
}
