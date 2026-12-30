import { Schema } from "effect";

export const FAIL: unique symbol = Symbol("fail");

type Fail = typeof FAIL;

type Expectation =
  | { readonly type: "literal"; readonly text: string; readonly ignoreCase: boolean }
  | { readonly type: "class"; readonly description: string }
  | { readonly type: "any" }
  | { readonly type: "end" }
  | { readonly type: "other"; readonly description: string };

export interface State {
  readonly input: string;
  pos: number;
  maxFailPos: number;
  expected: Expectation[];
  silent: number;
}

export type Parser<T> = (state: State) => T | Fail;

const fail = (state: State, expectation: Expectation): Fail => {
  if (state.silent > 0 || state.pos < state.maxFailPos) {
    return FAIL;
  }

  if (state.pos > state.maxFailPos) {
    state.maxFailPos = state.pos;
    state.expected = [];
  }

  state.expected.push(expectation);

  return FAIL;
};

export const lit =
  (text: string, ignoreCase = false): Parser<string> =>
  (state) => {
    const slice = state.input.slice(state.pos, state.pos + text.length);

    if (ignoreCase ? slice.toLowerCase() === text.toLowerCase() : slice === text) {
      state.pos += text.length;

      return slice;
    }

    return fail(state, { type: "literal", text, ignoreCase });
  };

export const cls =
  (test: RegExp, description: string): Parser<string> =>
  (state) => {
    const char = state.input.charAt(state.pos);

    if (char !== "" && test.test(char)) {
      state.pos += 1;

      return char;
    }

    return fail(state, { type: "class", description });
  };

export const any: Parser<string> = (state) => {
  if (state.pos < state.input.length) {
    const char = state.input.charAt(state.pos);
    state.pos += 1;

    return char;
  }

  return fail(state, { type: "any" });
};

type Values<T extends readonly Parser<unknown>[]> = {
  -readonly [K in keyof T]: T[K] extends Parser<infer V> ? V : never;
};

export const seq = <T extends readonly Parser<unknown>[]>(...parsers: T): Parser<Values<T>> => {
  const isComplete = (values: readonly unknown[]): values is Values<T> =>
    values.length === parsers.length;

  return (state) => {
    const start = state.pos;
    const values: unknown[] = [];

    for (const parser of parsers) {
      const value = parser(state);

      if (value === FAIL) {
        state.pos = start;

        return FAIL;
      }

      values.push(value);
    }

    return isComplete(values) ? values : FAIL;
  };
};

export const alt =
  <T>(...parsers: readonly Parser<T>[]): Parser<T> =>
  (state) => {
    for (const parser of parsers) {
      const value = parser(state);

      if (value !== FAIL) {
        return value;
      }
    }

    return FAIL;
  };

export const opt =
  <T>(parser: Parser<T>): Parser<T | null> =>
  (state) => {
    const value = parser(state);

    return value === FAIL ? null : value;
  };

export const star =
  <T>(parser: Parser<T>): Parser<T[]> =>
  (state) => {
    const values: T[] = [];

    for (;;) {
      const value = parser(state);

      if (value === FAIL) {
        return values;
      }

      values.push(value);
    }
  };

export const plus =
  <T>(parser: Parser<T>): Parser<T[]> =>
  (state) => {
    const values = star(parser)(state);

    return values === FAIL || values.length === 0 ? FAIL : values;
  };

export const map =
  <T, U>(parser: Parser<T>, f: (value: T, text: string) => U): Parser<U> =>
  (state) => {
    const start = state.pos;
    const value = parser(state);

    return value === FAIL ? FAIL : f(value, state.input.slice(start, state.pos));
  };

export const text = <T>(parser: Parser<T>): Parser<string> => map(parser, (_, matched) => matched);

export const not =
  <T>(parser: Parser<T>): Parser<undefined> =>
  (state) => {
    const start = state.pos;
    state.silent += 1;
    const value = parser(state);
    state.silent -= 1;
    state.pos = start;

    return value === FAIL ? undefined : FAIL;
  };

export const where =
  <T>(parser: Parser<T>, test: (value: T) => boolean): Parser<T> =>
  (state) => {
    const start = state.pos;
    const value = parser(state);

    if (value === FAIL) {
      return FAIL;
    }

    if (test(value)) {
      return value;
    }

    state.pos = start;

    return FAIL;
  };

export const named =
  <T>(name: string, parser: Parser<T>): Parser<T> =>
  (state) => {
    state.silent += 1;
    const value = parser(state);
    state.silent -= 1;

    return value === FAIL ? fail(state, { type: "other", description: name }) : value;
  };

export const lazy =
  <T>(get: () => Parser<T>): Parser<T> =>
  (state) =>
    get()(state);

const codeOf = (char: string) => char.codePointAt(0) ?? 0;

const hex = (char: string) => codeOf(char).toString(16).toUpperCase().padStart(2, "0");

const special = new Map([
  ["\\", "\\\\"],
  ['"', '\\"'],
  ["\0", "\\0"],
  ["\t", "\\t"],
  ["\n", "\\n"],
  ["\r", "\\r"],
]);

const escape = (value: string) =>
  value
    .split("")
    .map((char) => {
      const code = codeOf(char);

      return (
        special.get(char) ??
        (code < 0x20 || (code >= 0x7f && code <= 0x9f) ? `\\x${hex(char)}` : char)
      );
    })
    .join("");

const describe = (expectation: Expectation) => {
  switch (expectation.type) {
    case "literal": {
      return `"${escape(expectation.text)}"`;
    }

    case "class":
    case "other": {
      return expectation.description;
    }

    case "any": {
      return "any character";
    }

    case "end": {
      return "end of input";
    }

    default: {
      return expectation satisfies never;
    }
  }
};

export class TemplateSyntaxError extends Schema.TaggedError<
  TemplateSyntaxError,
  { readonly brand: unique symbol }
>()("TemplateSyntaxError", { message: Schema.String, offset: Schema.Int }) {}

const message = (expected: readonly Expectation[], found: string | null) => {
  const descriptions = [...new Set(expected.map(describe))].toSorted();

  const list =
    descriptions.length <= 2
      ? descriptions.join(" or ")
      : `${descriptions.slice(0, -1).join(", ")}, or ${descriptions.at(-1)}`;

  return `Expected ${list} but ${found === null ? "end of input" : `"${escape(found)}"`} found.`;
};

export const run = <T>(start: Parser<T>, input: string): T => {
  const state: State = { input, pos: 0, maxFailPos: 0, expected: [], silent: 0 };
  const value = start(state);

  if (value !== FAIL && state.pos === input.length) {
    return value;
  }

  if (value !== FAIL) {
    fail(state, { type: "end" });
  }

  const found = state.maxFailPos < input.length ? input.charAt(state.maxFailPos) : null;
  throw new TemplateSyntaxError({
    message: message(state.expected, found),
    offset: state.maxFailPos,
  });
};
