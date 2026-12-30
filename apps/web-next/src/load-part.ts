import { Effect } from "effect";

export const loadPart =
  <Module, Part>(load: () => Promise<Module>, pick: (module: Module) => Part) =>
  () =>
    Effect.runPromise(Effect.promise(load).pipe(Effect.map(pick)));
