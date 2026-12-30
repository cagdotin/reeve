import type { Html } from "effect/ui/html";
import type { Frame, Script } from "#demos/script";

const COMMANDS = [
  { keys: ["reeve", "budget", "show"], label: "This month's envelopes" },
  { keys: ["reeve", "import", "run"], label: "Bring in a bank file, no duplicates" },
  { keys: ["reeve", "undo"], label: "Take back the last change" },
] as const;

const FRAMES = COMMANDS.flatMap(({ keys }, command) => [
  { command, pressed: 0, wait: 370 },
  ...keys.map((_key, index) => ({
    command,
    pressed: index + 1,
    wait: index + 1 === keys.length ? 900 : 170,
  })),
  { command, pressed: 0, wait: 500 },
]);

const commandAt = (step: number) => FRAMES[step]?.command ?? 0;

const firstFrameOf = (command: number) => FRAMES.findIndex((frame) => frame.command === command);

export const shortcutsScript: Script = {
  waits: FRAMES.map(({ wait }) => wait),
  start: (step) => firstFrameOf((commandAt(step) + 1) % COMMANDS.length),
  stop: (step) => firstFrameOf(commandAt(step)),
};

export const Shortcuts = <M>(h: Html.H<M>, { step }: Frame) => {
  const command = commandAt(step);
  const pressed = FRAMES[step]?.pressed ?? 0;
  const { keys, label } = COMMANDS[command] ?? COMMANDS[0];

  return h.div.class("flex h-full flex-col items-center justify-center gap-4 p-5").children(
    h.div.class("flex items-center gap-1.5").children(
      keys.map((key, index) =>
        h.span
          .key(`${command}-${key}`)
          .class(
            "flex h-11 min-w-11 items-center justify-center rounded-xl border bg-background px-3 font-medium font-mono text-sm shadow-xs/5 transition-[box-shadow,border-color,translate] duration-100",
            pressed > index
              ? "translate-y-0.5 border-emerald-500/40 shadow-none"
              : "border-b-[3px]",
          )
          .children(key),
      ),
    ),
    h.span
      .key(label)
      .class(
        "inline-flex h-6 animate-rise items-center rounded-full border px-2.5 text-[0.6875rem] transition-colors duration-150 [--rise-time:0.18s] [--rise:4px]",
        pressed === keys.length
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "bg-background text-muted-foreground",
      )
      .children(label),
  );
};
