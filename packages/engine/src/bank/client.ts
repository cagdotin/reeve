import { BankError } from "@reeve/contract";
import type { BankAccountOffer, BankInfo } from "@reeve/contract/catalog";
import { Cause, Duration, Effect, Option, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Enable Banking needs an RS256-signed JWT, and Effect's Crypto has no signing API.
import { createPrivateKey, sign } from "node:crypto";
import type { BankCredentials } from "./credentials.ts";
import { nowMillis } from "../clock.ts";

const DEFAULT_URL = "https://api.enablebanking.com";

const TIMEOUT_MS = 30_000;

const TOKEN_SECONDS = 3600;

const MAX_PAGES = 100;

const base64url = (value: Schema.JsonObject) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const signToken = (credentials: BankCredentials, now: number = nowMillis()): string => {
  const issued = Math.floor(now / 1000);
  const body = `${base64url({ typ: "JWT", alg: "RS256", kid: credentials.applicationId })}.${base64url(
    {
      iss: "enablebanking.com",
      aud: "api.enablebanking.com",
      iat: issued,
      exp: issued + TOKEN_SECONDS,
    },
  )}`;
  const signature = sign("RSA-SHA256", Buffer.from(body), createPrivateKey(credentials.key));
  return `${body}.${signature.toString("base64url")}`;
};

const Failure = Schema.Struct({
  error: Schema.optional(Schema.NullOr(Schema.String)),
  code: Schema.optional(Schema.Unknown),
  message: Schema.optional(Schema.NullOr(Schema.String)),
});

const decodeFailure = Schema.decodeUnknownOption(Failure);

const refusal = (status: number, body: Schema.Json): BankError => {
  const fields = Option.getOrUndefined(decodeFailure(body));
  const code = fields?.error ?? String(status);
  const message = (fields?.message ?? `The bank provider answered ${status}`).slice(0, 200);
  return new BankError({ message, code });
};

const Aspsp = Schema.Struct({
  name: Schema.String,
  country: Schema.String,
  maximum_consent_validity: Schema.optional(Schema.NullOr(Schema.Finite)),
});

const SessionAccount = Schema.Struct({
  uid: Schema.String,
  name: Schema.optional(Schema.NullOr(Schema.String)),
  currency: Schema.optional(Schema.NullOr(Schema.String)),
  identification_hash: Schema.optional(Schema.NullOr(Schema.String)),
  account_id: Schema.optional(
    Schema.NullOr(Schema.Struct({ iban: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const Session = Schema.Struct({
  session_id: Schema.String,
  accounts: Schema.Array(SessionAccount),
  access: Schema.optional(
    Schema.NullOr(Schema.Struct({ valid_until: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const Party = Schema.optional(
  Schema.NullOr(Schema.Struct({ name: Schema.optional(Schema.NullOr(Schema.String)) })),
);

const ProviderTransactionSchema = Schema.Struct({
  entry_reference: Schema.optional(Schema.NullOr(Schema.String)),
  transaction_amount: Schema.Struct({ amount: Schema.String, currency: Schema.String }),
  credit_debit_indicator: Schema.optional(Schema.NullOr(Schema.String)),
  creditor: Party,
  debtor: Party,
  status: Schema.optional(Schema.NullOr(Schema.String)),
  booking_date: Schema.optional(Schema.NullOr(Schema.String)),
  value_date: Schema.optional(Schema.NullOr(Schema.String)),
  transaction_date: Schema.optional(Schema.NullOr(Schema.String)),
  remittance_information: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});

export type ProviderTransaction = typeof ProviderTransactionSchema.Type;

export { ProviderTransactionSchema as ProviderTransaction };

export const RawLine = Schema.Record(Schema.String, Schema.Json);

export type FetchedLine =
  | { readonly decoded: ProviderTransaction; readonly raw: typeof RawLine.Type }
  | { readonly decoded: null; readonly raw: Schema.Json };

const TransactionPage = Schema.Struct({
  transactions: Schema.Array(Schema.Json),
  continuation_key: Schema.optional(Schema.NullOr(Schema.String)),
});

const Balances = Schema.Struct({
  balances: Schema.Array(
    Schema.Struct({
      balance_amount: Schema.Struct({ amount: Schema.String, currency: Schema.String }),
      balance_type: Schema.String,
    }),
  ),
});

export type ProviderBalance = (typeof Balances.Type)["balances"][number];

interface OpenedSession {
  readonly sessionId: string;
  readonly validUntil: number | null;
  readonly accounts: readonly BankAccountOffer[];
}

const decodeJsonBody = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

const unreadable = () =>
  new BankError({ message: "The bank provider sent an answer reeve cannot read", code: null });

const decoder = <A>(schema: Schema.Codec<A, unknown>) => {
  const read = Schema.decodeUnknownOption(schema);
  return (answer: Schema.Json): Effect.Effect<A, BankError> =>
    Option.match(read(answer), {
      onNone: () => Effect.fail(unreadable()),
      onSome: (value) => Effect.succeed(value),
    });
};

const decodeRaw = Schema.decodeUnknownOption(RawLine);

const decodeLine = Schema.decodeUnknownOption(ProviderTransactionSchema);

const readLine = (sent: Schema.Json): FetchedLine =>
  Option.getOrElse(Option.all({ decoded: decodeLine(sent), raw: decodeRaw(sent) }), () => ({
    decoded: null,
    raw: sent,
  }));

export const bankClient = (credentials: BankCredentials) => {
  const base = process.env.REEVE_ENABLE_BANKING_URL ?? DEFAULT_URL;
  const request = <A>(
    schema: Schema.Codec<A, unknown>,
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: Schema.JsonObject,
  ): Effect.Effect<A, BankError> =>
    Effect.gen(function* exchange() {
      const headers = {
        Authorization: `Bearer ${signToken(credentials)}`,
        "Content-Type": "application/json",
      };
      const outgoing = HttpClientRequest.make(method)(`${base}${path}`, { headers });
      const answer = yield* HttpClient.HttpClient.pipe(
        Effect.flatMap((client) =>
          client.execute(
            body === undefined
              ? outgoing
              : HttpClientRequest.bodyText(outgoing, JSON.stringify(body), "application/json"),
          ),
        ),
        Effect.flatMap((response) =>
          response.text.pipe(
            Effect.map((text) => ({
              status: response.status,
              ok: response.status >= 200 && response.status < 300,
              body: text === "" ? null : Option.getOrNull(decodeJsonBody(text)),
            })),
          ),
        ),
        Effect.timeout(Duration.millis(TIMEOUT_MS)),
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(HttpClient.TracerPropagationEnabled, false),
        // oxlint-disable-next-line anti-slop-effect/require-cause-when-narrowing -- A provider request carries the signed token, so only a fixed sentence may leave this client.
        Effect.mapError(
          (error) =>
            new BankError({
              message: Cause.isTimeoutError(error)
                ? "The bank provider did not answer in time"
                : "Could not reach the bank provider",
              code: null,
            }),
        ),
      );
      if (!answer.ok) {
        return yield* refusal(answer.status, answer.body);
      }
      return yield* decoder(schema)(answer.body);
    });

  return {
    check: request(Schema.Unknown, "GET", "/application"),

    banks: (country: string): Effect.Effect<readonly BankInfo[], BankError> =>
      request(
        Schema.Struct({ aspsps: Schema.Array(Aspsp) }),
        "GET",
        `/aspsps?country=${encodeURIComponent(country.toUpperCase())}&service=AIS`,
      ).pipe(
        Effect.map(({ aspsps }) =>
          aspsps.map((aspsp) => ({
            name: aspsp.name,
            country: aspsp.country,
            maximumConsentDays:
              aspsp.maximum_consent_validity === undefined ||
              aspsp.maximum_consent_validity === null
                ? null
                : Math.floor(aspsp.maximum_consent_validity / 86_400),
          })),
        ),
      ),

    begin: (input: {
      readonly bank: string;
      readonly country: string;
      readonly state: string;
      readonly validUntil: Date;
    }) =>
      request(Schema.Struct({ url: Schema.String }), "POST", "/auth", {
        access: { valid_until: input.validUntil.toISOString() },
        aspsp: { name: input.bank, country: input.country },
        state: input.state,
        redirect_url: credentials.redirectUrl,
        psu_type: "personal",
      }),

    openSession: (code: string): Effect.Effect<OpenedSession, BankError> =>
      request(Session, "POST", "/sessions", { code }).pipe(
        Effect.map((session) => ({
          sessionId: session.session_id,
          validUntil:
            session.access?.valid_until !== undefined &&
            session.access?.valid_until !== null &&
            session.access?.valid_until !== ""
              ? Date.parse(session.access.valid_until)
              : null,
          accounts: session.accounts.map((account) => ({
            id: account.uid,
            name: account.name ?? null,
            iban: account.account_id?.iban ?? null,
            currency: account.currency ?? null,
            identificationHash: account.identification_hash ?? null,
          })),
        })),
      ),

    closeSession: (id: string) =>
      request(Schema.Unknown, "DELETE", `/sessions/${encodeURIComponent(id)}`),

    transactions: (input: {
      readonly account: string;
      readonly from: string;
      readonly to: string;
      readonly longest: boolean;
    }): Effect.Effect<readonly FetchedLine[], BankError> =>
      Effect.gen(function* transactions() {
        const lines: FetchedLine[] = [];
        let key: string | null = null;
        for (let page = 0; page < MAX_PAGES; page += 1) {
          const query = new URLSearchParams({
            date_from: input.from,
            date_to: input.to,
            transaction_status: "BOOK",
          });
          if (input.longest) {
            query.set("strategy", "longest");
          }
          if (key !== null) {
            query.set("continuation_key", key);
          }
          const answer: typeof TransactionPage.Type = yield* request(
            TransactionPage,
            "GET",
            `/accounts/${encodeURIComponent(input.account)}/transactions?${query}`,
          );
          lines.push(...answer.transactions.map(readLine));
          const next: string | null = answer.continuation_key ?? null;
          if (next === null) {
            return lines;
          }
          if (next === key) {
            return yield* new BankError({
              message: `The bank repeated a page of its lines from ${input.from} on, so some are missing and none were taken`,
              code: null,
            });
          }
          key = next;
        }
        return yield* new BankError({
          message: `The bank has more than ${MAX_PAGES} pages of lines from ${input.from} on, so none were taken. Unlink the account and link it again with a later first day`,
          code: null,
        });
      }),

    balances: (account: string): Effect.Effect<readonly ProviderBalance[], BankError> =>
      request(Balances, "GET", `/accounts/${encodeURIComponent(account)}/balances`).pipe(
        Effect.map(({ balances }) => balances),
      ),
  };
};
