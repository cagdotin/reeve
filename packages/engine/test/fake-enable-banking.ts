// @effect-diagnostics nodeBuiltinImport:off -- The fake bank serves the real client over a local socket with node:http and checks its RS256 tokens with node:crypto.
import { generateKeyPairSync, verify } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { DateTime, Effect, Schema } from "effect";
import type { Scope } from "effect";
import { present } from "./helpers.ts";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

export const TEST_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

export const TEST_APP = "11111111-2222-3333-4444-555555555555";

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
  readonly [field: string]: unknown;
}

export interface FakeAccount {
  readonly uid: string;
  readonly name?: string;
  readonly currency?: string;
  readonly identification_hash?: string;
  readonly iban?: string;
  lines: FakeLine[];
  balances?: readonly { readonly type: string; readonly amount: string }[];
}

const AuthRequest = Schema.Struct({
  psu_type: Schema.String,
  redirect_url: Schema.String,
  state: Schema.String,
  access: Schema.Struct({ valid_until: Schema.String }),
});

export type AuthRequest = typeof AuthRequest.Type;

const decodeAuthRequest = Schema.decodeUnknownSync(AuthRequest);

export interface FakeBank {
  readonly url: string;
  readonly requests: { readonly method: string; readonly path: string }[];
  readonly accounts: Map<string, FakeAccount>;
  sessionAccounts: FakeAccount[];
  validUntil: string;
  pageSize: number;
  failure: { readonly status: number; readonly body: unknown } | null;
  auths: AuthRequest[];
}

const checkToken = (request: IncomingMessage, key: KeyObject): boolean => {
  const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];

  if (token === undefined) {
    return false;
  }

  const [head, body, signature] = token.split(".");

  if (head === undefined || body === undefined || signature === undefined) {
    return false;
  }

  const header = JSON.parse(Buffer.from(head, "base64url").toString()) as Record<string, unknown>;
  const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as Record<string, number>;

  return (
    header.alg === "RS256" &&
    header.kid === TEST_APP &&
    payload.iss === ("enablebanking.com" as never) &&
    payload.aud === ("api.enablebanking.com" as never) &&
    present(payload.exp) - present(payload.iat) <= 86_400 &&
    verify("RSA-SHA256", Buffer.from(`${head}.${body}`), key, Buffer.from(signature, "base64url"))
  );
};

const readBody = (request: IncomingMessage, then: (body: Record<string, unknown>) => void) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk: Buffer) => chunks.push(chunk));
  request.on("end", () => {
    then(
      chunks.length === 0
        ? {}
        : (JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>),
    );
  });
};

const pointBankClientAt = (url: string) => {
  process.env.REEVE_ENABLE_BANKING_URL = url;
};

const forgetBankClientUrl = () => {
  delete process.env.REEVE_ENABLE_BANKING_URL;
};

const answer = (response: ServerResponse, status: number, body: unknown) => {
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
      failure: null,
      auths: [],
    };

    const route = (
      request: IncomingMessage,
      response: ServerResponse,
      url: URL,
      body: Record<string, unknown>,
    ) => {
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
        if (body.code !== "good-code") {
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

      const match = /^\/accounts\/([^/]+)\/(transactions|balances)$/.exec(url.pathname);
      const account = match === null ? undefined : bank.accounts.get(present(match[1]));

      if (match !== null && account === undefined) {
        answer(response, 404, { error: "ACCOUNT_DOES_NOT_EXIST", message: "No account" });

        return;
      }

      if (account !== undefined && match?.[2] === "balances") {
        answer(response, 200, {
          balances: (account.balances ?? []).map((each) => ({
            balance_amount: { amount: each.amount, currency: account.currency ?? "EUR" },
            balance_type: each.type,
          })),
        });

        return;
      }

      if (account !== undefined && match?.[2] === "transactions") {
        const start = Number(url.searchParams.get("continuation_key") ?? "0");
        const page = account.lines.slice(start, start + bank.pageSize);
        const next = start + bank.pageSize;

        answer(response, 200, {
          transactions: page,
          continuation_key: next < account.lines.length ? String(next) : null,
        });

        return;
      }

      answer(response, 404, { error: "NOT_FOUND", message: url.pathname });
    };

    const server: Server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://fake");
      bank.requests.push({ method: request.method ?? "", path: `${url.pathname}${url.search}` });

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
      Effect.callback<void>((resume) => {
        server.listen(0, "127.0.0.1", () => {
          resume(Effect.void);
        });
      }),
      () =>
        Effect.callback<void>((resume) => {
          server.closeAllConnections();
          server.close(() => {
            resume(Effect.void);
          });
        }),
    );
    // SAFETY: a server listening on a TCP port has an AddressInfo address.
    const { port } = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}`;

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
