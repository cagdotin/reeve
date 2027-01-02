import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { REPOSITORY } from "../links.ts";
import { CommandLine, CommandWords, Facts, Head, Link, TerminalBar } from "../pieces.ts";

const COMMANDS = [
  "git clone https://github.com/cagdotin/reeve.git",
  "cd reeve",
  "mise run setup",
  "mise exec -- pnpm dev",
];

export const SETUP = COMMANDS.join("\n");

export const Run = <M>(h: Html.H<M>, copy: View.Content<M>) =>
  h.section.attr("id", "run").children(
    Head(h, "Run reeve", [
      "There is no download yet, so reeve runs from its source. You need ",
      Link(h, "https://mise.jdx.dev", "mise"),
      ", which installs the right versions of everything else.",
    ]),
    h.div
      .class("term")
      .children(
        TerminalBar(h, copy),
        h.pre
          .attr("tabindex", "0")
          .children(
            h.code(
              COMMANDS.flatMap((command, index) => [
                index === 0 ? "" : "\n",
                CommandWords(h, command),
              ]),
            ),
          ),
      ),
    Facts(h, [
      {
        title: "In a browser",
        text: [
          "To use reeve without the desktop app, end with this instead:",
          CommandLine(h, "mise exec -- pnpm dev:web"),
        ],
      },
      {
        title: "As a Mac app",
        text: [
          "Build an app you can keep in your Applications folder:",
          CommandLine(h, "mise exec -- pnpm package"),
        ],
      },
      {
        title: "In Pi Roam",
        text: [
          "Build the plugin and add its folder in Pi. ",
          Link(h, `${REPOSITORY}#in-pi-roam`, "How to install it"),
          ".",
        ],
      },
    ]),
  );
