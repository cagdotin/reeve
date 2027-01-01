import { invalid, uuidv7 } from "@earendil-works/pi-roam/v1";
import { PIECE_BYTES } from "./contract.ts";

const LARGEST = 64 * 1024 * 1024;

const MOST_AT_ONCE = 16;

const joined = (pieces: readonly Uint8Array[]) => new Uint8Array(Buffer.concat(pieces));

const keptWithin = <T>(kept: Map<string, T>, id: string, value: T) => {
  kept.delete(id);
  kept.set(id, value);
  for (const oldest of kept.keys()) {
    if (kept.size <= MOST_AT_ONCE) {
      return;
    }
    kept.delete(oldest);
  }
};

interface FirstPiece {
  readonly body: Uint8Array;
  readonly more: string | null;
}

export class Transfers {
  readonly #uploads = new Map<string, readonly Uint8Array[]>();
  readonly #answers = new Map<string, Uint8Array>();

  add(id: string, piece: Uint8Array) {
    const pieces = [...(this.#uploads.get(id) ?? []), piece];
    if (pieces.reduce((sum, each) => sum + each.length, 0) > LARGEST) {
      this.#uploads.delete(id);
      throw invalid("args", "cagin.reeve: a request to reeve holds at most 64 MiB");
    }
    keptWithin(this.#uploads, id, pieces);
  }

  whole(id: string | null, last: Uint8Array | null): Uint8Array | null {
    if (id === null) {
      return last;
    }
    const pieces = this.#uploads.get(id);
    this.#uploads.delete(id);
    if (pieces === undefined) {
      throw invalid("args", "cagin.reeve: this upload is gone, send it again");
    }
    return joined(last === null ? pieces : [...pieces, last]);
  }

  first(answer: Uint8Array): FirstPiece {
    if (answer.length <= PIECE_BYTES) {
      return { body: answer, more: null };
    }
    const more = uuidv7();
    keptWithin(this.#answers, more, answer.subarray(PIECE_BYTES));
    return { body: answer.subarray(0, PIECE_BYTES), more };
  }

  next(id: string) {
    const answer = this.#answers.get(id);
    this.#answers.delete(id);
    if (answer === undefined) {
      throw invalid("args", "cagin.reeve: the rest of this answer is gone, ask again");
    }
    return this.first(answer);
  }
}
