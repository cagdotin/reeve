import { Api } from "@reeve/contract/api";
import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import type { Query } from "effect/ui";
import { Toaster } from "@reeve/ui/toasts";
import { failureToast, showToast } from "#toasts/services/Notify";
import { BookData, FRESH, refreshesBook } from "./book-data.ts";
import { describeFailure } from "./failure.ts";
import { ReeveClient } from "./services/ReeveClient.ts";

type Groups = (typeof Api)["groups"][keyof (typeof Api)["groups"]];
type Name = UiHttpApi.Supported<Groups, "operations">;
type Endpoint<E extends Name> = UiHttpApi.Endpoint<Groups, "operations", E>;
type Input<E extends Name> = Schema.Struct<UiHttpApi.ArgsFields<Endpoint<E>>>;
type Args<E extends Name> = Command.ArgsOf<Input<E>>;
type Success<E extends Name> = Schema.Codec<UiHttpApi.Success<Endpoint<E>>>;
type Failure<E extends Name> = Schema.Codec<UiHttpApi.Error<Endpoint<E>>>;
type Done<E extends Name> = Schema.Codec<UiHttpApi.Success<Endpoint<E>> | Component.Noop>;

interface Operation<E extends Name> {
  readonly operation: E;
}

interface Live<Self, Needs = never> {
  readonly layer: Layer.Layer<Self, never, ReeveClient | Needs>;
}

type Read<E extends Name> = Query.Service<Operation<E>, E, Input<E>, Success<E>, Failure<E>> &
  Live<Operation<E>>;

interface Attempted<E extends Name> {
  readonly attempted: E;
}

type Attempt<E extends Name> = Command.Service<
  Attempted<E>,
  string,
  Args<E>,
  Success<E>,
  false,
  Failure<E>
> &
  Live<Attempted<E>>;

type Write<E extends Name> = Command.Service<Operation<E>, E, Args<E>, Done<E>, false> &
  Live<Operation<E>, Toaster>;

const target = { api: Api, client: ReeveClient, group: "operations" } as const;

export function read<const E extends Name>(endpoint: E): Read<E>;
export function read(endpoint: Name) {
  return UiHttpApi.QueryService<Operation<Name>>()(endpoint, {
    ...target,
    endpoint,
    staleTime: FRESH,
    tags: [BookData],
  });
}

const attemptOf = (endpoint: Name) => {
  const key = ["try", endpoint].join(" ");
  return UiHttpApi.CommandService<Attempted<Name>>()(key, {
    ...target,
    endpoint,
    invalidates: refreshesBook,
  });
};

export function attempt<const E extends Name>(endpoint: E): Attempt<E>;
export function attempt(endpoint: Name) {
  return attemptOf(endpoint);
}

export const orNoop = <S extends Schema.Top>(success: S) => Schema.Union([success, Component.Noop]);

export const orToast =
  (toaster: Toaster["Service"]) =>
  <A, E extends { readonly message: string }, R>(work: Effect.Effect<A, E, R>) =>
    work.pipe(
      Effect.matchEffect({
        onSuccess: Effect.succeed,
        onFailure: (problem) =>
          showToast(toaster, failureToast(describeFailure(problem))).pipe(
            Effect.as(Component.noop),
          ),
      }),
    );

export function write<const E extends Name>(endpoint: E): Write<E>;
export function write(endpoint: Name) {
  const Attempted = attemptOf(endpoint);
  const { args, success } = UiHttpApi.schemas({ ...target, endpoint });
  const Written = Command.Service<Operation<Name>>()(endpoint, {
    args,
    success: orNoop(success),
    invalidates: refreshesBook,
  });
  const layer = Written.toLayer(
    Effect.map(
      Effect.all([Attempted, Toaster]),
      ([run, toaster]) =>
        (input) =>
          run(input).pipe(orToast(toaster)),
    ),
  ).pipe(Layer.provide(Attempted.layer));
  return Object.assign(Written, { layer });
}

export const whenDone =
  <A, M, N = Component.Noop>(then: (done: A) => M, refused?: () => N) =>
  (outcome: A | Component.Noop) =>
    Component.isNoop(outcome) ? (refused?.() ?? outcome) : then(outcome);
