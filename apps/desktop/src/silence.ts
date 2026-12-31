import { Duration, Effect, Option } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

export interface Patience {
  readonly every: Duration.Duration;
  readonly misses: number;
}

export const PATIENCE: Patience = { every: Duration.seconds(5), misses: 24 };

export const answersHealth = (url: string) =>
  HttpClient.get(`${url}/api/health`).pipe(
    Effect.flatMap((response) => response.text),
    Effect.as(true),
    Effect.orElseSucceed(() => false),
    Effect.provide(FetchHttpClient.layer),
  );

const ask = (answers: Effect.Effect<boolean>, { every }: Patience) =>
  Effect.all([answers.pipe(Effect.timeoutOption(every)), Effect.sleep(every)], {
    concurrency: "unbounded",
  }).pipe(Effect.map(([answered]) => Option.getOrElse(answered, () => false)));

export const untilSilent = Effect.fnUntraced(function* untilSilent(
  answers: Effect.Effect<boolean>,
  patience: Patience,
) {
  let misses = 0;
  while (misses < patience.misses) {
    misses = (yield* ask(answers, patience)) ? 0 : misses + 1;
  }
});

export const untilAnswers = Effect.fnUntraced(function* untilAnswers(
  answers: Effect.Effect<boolean>,
  patience: Patience,
) {
  let answered = false;
  while (!answered) {
    answered = yield* ask(answers, patience);
  }
});
