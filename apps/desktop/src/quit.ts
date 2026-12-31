import { Duration, Effect } from "effect";

interface QuittingApp {
  readonly on: (
    event: "will-quit",
    listener: (event: { readonly preventDefault: () => void }) => void,
  ) => void;
  readonly quit: () => void;
}

export const stopBeforeExit = (app: QuittingApp, stop: Effect.Effect<void>) => {
  let state: "running" | "stopping" | "stopped" = "running";
  app.on("will-quit", (event) => {
    if (state === "stopped") {
      return;
    }
    event.preventDefault();
    if (state === "stopping") {
      return;
    }
    state = "stopping";
    Effect.runFork(
      stop.pipe(
        Effect.andThen(Effect.sleep(Duration.millis(1))),
        Effect.ensuring(
          Effect.sync(() => {
            state = "stopped";
            app.quit();
          }),
        ),
      ),
    );
  });
  return { begun: () => state !== "running" };
};
