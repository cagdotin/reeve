import { Effect } from "effect";
import { Component } from "effect/ui";

export const lazyPart = <
  Name extends string,
  Module extends Readonly<Record<Name, Component.Mountable.Any>>,
>(
  name: Name,
  load: () => Promise<Module>,
) =>
  Component.lazy<Module[Name]>(name, () =>
    Effect.runPromise(Effect.promise(load).pipe(Effect.map((module) => module[name]))),
  );
