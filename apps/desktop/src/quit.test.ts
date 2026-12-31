import { expect, it } from "@effect/vitest";
import { Deferred, Effect } from "effect";
import { stopBeforeExit } from "./quit.ts";

type Listener = (event: { readonly preventDefault: () => void }) => void;

class AppWithOneWindow {
  keepsEditing = true;
  private readonly listeners = new Map<string, Listener>();
  private readonly exit: () => void;

  constructor(exit: () => void) {
    this.exit = exit;
  }

  on(name: string, listener: Listener) {
    this.listeners.set(name, listener);
  }

  quit() {
    if (this.wasPrevented("before-quit") || this.keepsEditing) {
      return;
    }
    if (!this.wasPrevented("will-quit")) {
      this.exit();
    }
  }

  private wasPrevented(name: string) {
    let prevented = false;
    this.listeners.get(name)?.({
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  }
}

it.live("the server stops only once every window has agreed to close", () =>
  Effect.gen(function* keepsEditingThenQuits() {
    const exited = yield* Deferred.make<boolean>();
    const app = new AppWithOneWindow(() => {
      Deferred.doneUnsafe(exited, Effect.succeed(true));
    });
    let running = true;
    const quitting = stopBeforeExit(
      app,
      Effect.sync(() => {
        running = false;
      }),
    );
    app.quit();
    expect(running, "Keep editing leaves the server running").toBe(true);
    expect(quitting.begun()).toBe(false);
    app.keepsEditing = false;
    app.quit();
    yield* Deferred.await(exited);
    expect(running, "the server stopped before the app exited").toBe(false);
  }),
);
