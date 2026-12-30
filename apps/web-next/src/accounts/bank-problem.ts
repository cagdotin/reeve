import type { BankLink } from "@reeve/contract/catalog";
import { Match } from "effect";
import { constUndefined } from "effect/Function";

export const bankProblem = (link: BankLink): string | undefined =>
  Match.value(link.status).pipe(
    Match.when("reauth_required", () => `The consent at ${link.bank} has ended`),
    Match.whenOr(
      "attention",
      "failed",
      () => link.statusMessage ?? `The last fetch from ${link.bank} failed`,
    ),
    Match.whenOr("new", "ok", "rate_limited", constUndefined),
    Match.exhaustive,
  );
