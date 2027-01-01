// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { invalid } from "@earendil-works/pi-roam/v1";
import type { Context, JsonValue, Reference, SessionId } from "@earendil-works/pi-roam/v1";
import { ask } from "./call.ts";
import { requestOf, resolver, UnsafeRequestError } from "./operations.ts";
import type { Catalog, ReeveOperation } from "./operations.ts";
import { CannotNameError } from "./cannot-name.ts";
import { AnyJson, JsonRecord, parsed } from "./parsed.ts";
import { usually, verdictFor } from "./policy.ts";
import type { OperationInput } from "./policy.ts";
import { previewOf } from "./preview.ts";
import type { Reeve } from "./reeve.ts";

const DEFAULT_BOOK = "~";

const JSON_TYPE = "application/json";

const callerOf = (session: SessionId) => `pi:${session}`;

const refuse = (why: string) => invalid("args", `reeve: ${why}`);

const useOf = (operation: ReeveOperation) => usually(operation.name).kind;

const toolOf = ({ name, readonly }: ReeveOperation): RunAs["tool"] =>
  readonly && usually(name).kind === "free" ? "read" : "write";

const matches = (words: readonly string[], { name, description }: ReeveOperation) => {
  const text = `${name.replaceAll("_", " ")} ${name} ${description}`.toLowerCase();
  return words.every((word) => text.includes(word));
};

const checkBook = (operation: ReeveOperation, { book }: OperationInput) => {
  if (operation.inBook && (book === undefined || book === null || book === DEFAULT_BOOK)) {
    throw refuse(
      `${operation.name} needs \`book\`: the id on_screen names, or one of list_books. Never guess it.`,
    );
  }
};

interface RunAs {
  readonly tool: "read" | "write";
  readonly approved: string | null;
  readonly session: SessionId;
}

export class AgentCalls {
  readonly #catalog: Catalog;
  readonly #byName: ReadonlyMap<string, ReeveOperation>;
  readonly #resolve: ReturnType<typeof resolver>;
  readonly #reeve: Reference<typeof Reeve>;

  constructor(catalog: Catalog, reeve: Reference<typeof Reeve>) {
    this.#catalog = catalog;
    this.#byName = new Map(catalog.operations.map((each) => [each.name, each]));
    this.#resolve = resolver(catalog.operations);
    this.#reeve = reeve;
  }

  find(query: string) {
    const words = query
      .toLowerCase()
      .split(/\s+/u)
      .filter((word) => word !== "");
    return this.#catalog.operations
      .filter((operation) => matches(words, operation))
      .map((operation) => ({
        name: operation.name,
        description: operation.description,
        use: useOf(operation),
        tool: toolOf(operation),
      }));
  }

  describe(names: readonly string[]) {
    return names.map((name) => {
      const operation = this.named(name);
      return {
        name,
        description: operation.description,
        use: useOf(operation),
        input: operation.input,
      };
    });
  }

  async run(name: string, input: OperationInput, { tool, approved, session }: RunAs, ctx: Context) {
    const operation = this.named(name);
    checkBook(operation, input);
    if (tool === "read" && !operation.readonly) {
      throw refuse(`${name} changes the budget. Run it with the write tool.`);
    }
    const verdict = verdictFor(name, input);
    if (verdict.kind === "refused") {
      throw refuse(verdict.why);
    }
    if (verdict.kind === "ask") {
      if (approved === null) {
        throw refuse(`${name} needs a person's approval. Run it with the write tool.`);
      }
      const { seal } = await this.preview(name, input, session, ctx);
      if (seal !== approved) {
        throw refuse(
          "the budget changed after a person approved this, so nothing was done. Read it again and ask anew.",
        );
      }
    }
    return await this.send(operation, input, session, ctx);
  }

  async preview(name: string, input: OperationInput, session: SessionId, ctx: Context) {
    const operation = this.named(name);
    checkBook(operation, input);
    this.#requestFor(operation, input);
    try {
      return await previewOf(this, name, input, session, ctx);
    } catch (error) {
      throw error instanceof CannotNameError
        ? refuse(`nobody was asked about ${name}: ${error.message}. Nothing was changed.`)
        : error;
    }
  }

  async undo(book: string, session: SessionId, ctx: Context) {
    const input = { book, by: callerOf(session) };
    const operation = this.named("undo");
    checkBook(operation, input);
    return await this.send(operation, input, session, ctx);
  }

  async send(
    operation: ReeveOperation,
    input: OperationInput,
    session: SessionId,
    ctx: Context,
  ): Promise<JsonValue> {
    const answer = await ask(
      this.#reeve,
      {
        method: operation.method,
        ...this.#requestFor(operation, input),
        type: JSON_TYPE,
        caller: callerOf(session),
      },
      ctx,
    );
    const text = new TextDecoder().decode(answer.body);
    if (answer.status >= 400) {
      const message = parsed(JsonRecord, text)?.message;
      throw refuse(`${operation.name}: ${String(message ?? `failed with ${answer.status}`)}`);
    }
    return answer.type?.startsWith(JSON_TYPE) === true ? (parsed(AnyJson, text) ?? null) : text;
  }

  named(name: string) {
    const operation = this.#byName.get(name);
    if (operation === undefined) {
      throw refuse(`there is no operation ${name}. The operations tool finds them.`);
    }
    return operation;
  }

  #requestFor(operation: ReeveOperation, input: OperationInput) {
    try {
      return requestOf(operation, input, this.#resolve);
    } catch (error) {
      throw error instanceof UnsafeRequestError
        ? refuse(`${operation.name}: ${error.message}. Nothing was sent.`)
        : error;
    }
  }
}
