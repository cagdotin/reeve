// @effect-diagnostics nodeBuiltinImport:off -- The fake bank serves the real client over a local socket with node:http and checks its RS256 tokens with node:crypto.
import { generateKeyPairSync, verify } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { DateTime, Effect, Predicate, Schema } from "effect";
import type { Scope } from "effect";
import { assert } from "vitest";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

export const TEST_KEY = privateKey.export({ type: "pkcs8", format: "pem" });

export const TEST_APP = "11111111-2222-3333-4444-555555555555";

type Loose =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly Loose[]
  | { readonly [field: string]: Loose };

export interface FakeLine {
  readonly entry_reference?: string | null;
  readonly transaction_amount: { readonly amount: string; readonly currency: string };
  readonly credit_debit_indicator?: "CRDT" | "DBIT";
  readonly creditor?: { readonly name: string } | null;
  readonly debtor?: { readonly name: string } | null;
  readonly status?: string;
  readonly booking_date?: string;
  readonly transaction_date?: string;
  readonly remittance_information?: readonly string[];
  readonly [field: string]: Loose;
}

export interface FakeAccount {
  readonly uid: string;
  readonly name?: string;
  readonly currency?: string;
  readonly identification_hash?: string;
  readonly iban?: string;
  lines: FakeLine[];
  balances?: readonly {
    readonly type: string;
    readonly amount: string;
    readonly currency?: string;
  }[];
}

const Authorization = Schema.Struct({
  psu_type: Schema.String,
  redirect_url: Schema.String,
  state: Schema.String,
  access: Schema.Struct({ valid_until: Schema.String }),
});

export type AuthRequest = typeof Authorization.Type;

const decodeAuthRequest = Schema.decodeUnknownSync(Schema.fromJsonString(Authorization));

const decodeSessionRequest = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ code: Schema.optionalKey(Schema.String) })),
);

const decodeTokenHeader = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ alg: Schema.String, kid: Schema.String })),
);

const decodeTokenClaims = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      iss: Schema.String,
      aud: Schema.String,
      exp: Schema.Finite,
      iat: Schema.Finite,
    }),
  ),
);

export interface FakeBank {
  readonly url: string;
  readonly requests: { readonly method: string; readonly path: string }[];
  readonly accounts: Map<string, FakeAccount>;
  sessionAccounts: FakeAccount[];
  validUntil: string;
  pageSize: number;
  oddLines: readonly Loose[];
  repeatedKey: string | null;
  failure: { readonly status: number; readonly body: Loose } | null;
  balancesFail: boolean;
  longestRefusal: { readonly status: number; readonly body: Loose } | null;
  auths: AuthRequest[];
}

const tracingHeaders = ["traceparent", "b3"];

const checkToken = (request: IncomingMessage, key: KeyObject): boolean => {
  const token = /^Bearer (?<token>.+)$/u.exec(request.headers.authorization ?? "")?.groups?.token;
  if (token === undefined) {
    return false;
  }
  const [head, body, signature] = token.split(".");
  if (head === undefined || body === undefined || signature === undefined) {
    return false;
  }
  const header = decodeTokenHeader(Buffer.from(head, "base64url").toString());
  const payload = decodeTokenClaims(Buffer.from(body, "base64url").toString());
  return (
    header.alg === "RS256" &&
    header.kid === TEST_APP &&
    payload.iss === "enablebanking.com" &&
    payload.aud === "api.enablebanking.com" &&
    payload.exp - payload.iat <= 86_400 &&
    verify("RSA-SHA256", Buffer.from(`${head}.${body}`), key, Buffer.from(signature, "base64url"))
  );
};

const readBody = (request: IncomingMessage, then: (body: string) => void) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });
  request.on("end", () => {
    then(chunks.length === 0 ? "{}" : Buffer.concat(chunks).toString());
  });
};

const pointBankClientAt = (url: string) => {
  process.env.REEVE_ENABLE_BANKING_URL = url;
};

const forgetBankClientUrl = () => {
  delete process.env.REEVE_ENABLE_BANKING_URL;
};

const sumOf = ({ currency = "EUR", lines }: FakeAccount) => {
  let cents = 0;
  for (const { credit_debit_indicator: side, transaction_amount: sent } of lines) {
    if (sent.currency === currency) {
      cents += Math.round(Number(sent.amount) * 100) * (side === "DBIT" ? -1 : 1);
    }
  }
  return { type: "CLBD", amount: (cents / 100).toFixed(2), currency };
};

const answer = (response: ServerResponse, status: number, body: Loose) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

export const startFakeBank: Effect.Effect<FakeBank, never, Scope.Scope> = Effect.gen(
  function* startFakeBank() {
    const key = publicKey;
    const bank: Omit<FakeBank, "url"> = {
      requests: [],
      accounts: new Map(),
      sessionAccounts: [],
      validUntil: DateTime.formatIso(DateTime.add(yield* DateTime.now, { days: 180 })),
      pageSize: 50,
      oddLines: [],
      repeatedKey: null,
      failure: null,
      balancesFail: false,
      longestRefusal: null,
      auths: [],
    };

    const answerAccount = (response: ServerResponse, url: URL) => {
      const asked = /^\/accounts\/(?<uid>[^/]+)\/(?<resource>transactions|balances)$/u.exec(
        url.pathname,
      )?.groups;
      if (asked === undefined) {
        answer(response, 404, { error: "NOT_FOUND", message: url.pathname });
        return;
      }
      const account = bank.accounts.get(asked.uid ?? "");
      if (account === undefined) {
        answer(response, 404, { error: "ACCOUNT_DOES_NOT_EXIST", message: "No account" });
        return;
      }

      if (asked.resource === "balances" && bank.balancesFail) {
        answer(response, 500, { error: "ASPSP_ERROR", message: "No balance now" });
        return;
      }
      if (asked.resource === "balances") {
        answer(response, 200, {
          balances: (account.balances ?? [sumOf(account)]).map((each) => ({
            balance_amount: {
              amount: each.amount,
              currency: each.currency ?? account.currency ?? "EUR",
            },
            balance_type: each.type,
          })),
        });
        return;
      }
      if (bank.longestRefusal !== null && url.searchParams.get("strategy") === "longest") {
        answer(response, bank.longestRefusal.status, bank.longestRefusal.body);
        return;
      }
      const start = Number(url.searchParams.get("continuation_key") ?? "0") || 0;
      const next = start + bank.pageSize;
      answer(response, 200, {
        transactions: [...account.lines.slice(start, next), ...bank.oddLines],
        continuation_key: next < account.lines.length ? (bank.repeatedKey ?? String(next)) : null,
      });
    };

    const route = (request: IncomingMessage, response: ServerResponse, url: URL, body: string) => {
      if (url.pathname === "/application") {
        answer(response, 200, { name: "test" });
        return;
      }

      if (url.pathname === "/aspsps") {
        answer(response, 200, {
          aspsps: [
            { name: "Erste Bank", country: "AT", maximum_consent_validity: 15_552_000 },
            { name: "Revolut", country: "AT", maximum_consent_validity: 7_776_000 },
          ].filter((each) => each.country === url.searchParams.get("country")),
        });
        return;
      }

      if (url.pathname === "/auth" && request.method === "POST") {
        const auth = decodeAuthRequest(body);
        bank.auths.push(auth);
        answer(response, 200, {
          url: `https://bank.example/approve?state=${auth.state}`,
          authorization_id: "auth-1",
        });
        return;
      }

      if (url.pathname === "/sessions" && request.method === "POST") {
        if (decodeSessionRequest(body).code !== "good-code") {
          answer(response, 422, { error: "EXPIRED_AUTHORIZATION_CODE", message: "Used" });
          return;
        }
        for (const account of bank.sessionAccounts) {
          bank.accounts.set(account.uid, account);
        }
        answer(response, 200, {
          session_id: "session-1",
          access: { valid_until: bank.validUntil },
          accounts: bank.sessionAccounts.map((account) => ({
            uid: account.uid,
            name: account.name ?? null,
            currency: account.currency ?? "EUR",
            identification_hash: account.identification_hash ?? null,
            account_id: { iban: account.iban ?? null },
          })),
        });
        return;
      }

      if (url.pathname.startsWith("/sessions/") && request.method === "DELETE") {
        answer(response, 200, { message: "OK" });
        return;
      }
      answerAccount(response, url);
    };

    const server: Server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://fake");
      bank.requests.push({ method: request.method ?? "", path: `${url.pathname}${url.search}` });
      if (tracingHeaders.some((name) => name in request.headers)) {
        answer(response, 400, { error: "TRACED", message: "reeve sent the bank a tracing header" });
        return;
      }
      if (!checkToken(request, key)) {
        answer(response, 401, { error: "UNAUTHORIZED", message: "Bad token" });
        return;
      }

      if (bank.failure !== null) {
        answer(response, bank.failure.status, bank.failure.body);
        return;
      }
      readBody(request, (body) => {
        route(request, response, url, body);
      });
    });

    yield* Effect.acquireRelease(
      Effect.callback<undefined>((resume) => {
        server.listen(0, "127.0.0.1", () => {
          resume(Effect.undefined);
        });
      }),
      () =>
        Effect.callback<undefined>((resume) => {
          server.closeAllConnections();
          server.close(() => {
            resume(Effect.undefined);
          });
        }),
    );
    const address = server.address();
    assert(address !== null && !Predicate.isString(address), "the fake bank listens on a TCP port");
    const url = `http://127.0.0.1:${address.port}`;
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        pointBankClientAt(url);
      }),
      () => Effect.sync(forgetBankClientUrl),
    );
    return Object.assign(bank, { url });
  },
);

export const line = (
  id: string | null,
  date: string,
  cents: number,
  party: string,
  extra: Partial<FakeLine> = {},
): FakeLine => ({
  entry_reference: id,
  transaction_amount: {
    amount: (Math.abs(cents) / 100).toFixed(2),
    currency: "EUR",
  },
  credit_debit_indicator: cents < 0 ? "DBIT" : "CRDT",
  ...(cents < 0 ? { creditor: { name: party } } : { debtor: { name: party } }),
  status: "BOOK",
  booking_date: date,
  ...extra,
});
