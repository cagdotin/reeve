import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Picture } from "./picture.ts";

type Words<M> = string | null | View.Children<M, never>;

interface Fact<M> {
  readonly title: string;
  readonly text: Words<M>;
}

export const Link = <M>(h: Html.H<M>, href: string, text: string) =>
  h.a.attr("href", href).children(text);

export const Head = <M>(h: Html.H<M>, title: string, text: Words<M>) =>
  h.div.class("head").children(h.h2(title), text === null ? null : h.p(text));

export const Facts = <M>(h: Html.H<M>, facts: readonly Fact<M>[]) =>
  h.dl
    .class("facts")
    .children(facts.map(({ text, title }) => h.div.key(title).children(h.dt(title), h.dd(text))));

interface Detail {
  readonly picture: Parameters<typeof Picture>[1];
  readonly isDialog?: boolean;
  readonly title: string;
  readonly text: string;
}

export const Details = <M>(h: Html.H<M>, details: readonly Detail[]) =>
  h.div
    .class("details")
    .children(
      details.map(({ isDialog = false, picture, text, title }) =>
        h.article
          .key(title)
          .children(
            h.div.class(isDialog ? "shot dialog" : "shot").children(Picture(h, picture)),
            h.h3(title),
            h.p(text),
          ),
      ),
    );

export const AppWindow = <M>(h: Html.H<M>, picture: Omit<Parameters<typeof Picture>[1], "width">) =>
  h.div.class("window").children(Picture(h, { ...picture, width: 2400, onPhones: true }));

const lookOf = (word: string, index: number) => {
  if (index === 0) {
    return "fn";
  }
  return word.startsWith("-") ? "flag" : "arg";
};

export const CommandWords = <M>(h: Html.H<M>, command: string) =>
  h.span
    .class("cmd")
    .children(
      command
        .split(" ")
        .flatMap((word, index) => [
          index === 0 ? "" : " ",
          h.span.class(lookOf(word, index)).children(word),
        ]),
    );

export const CommandLine = <M>(h: Html.H<M>, command: string) =>
  h.code.class("line").children(CommandWords(h, command));

export const TerminalBar = <M>(h: Html.H<M>, action: View.Content<M> | null = null) =>
  h.div.class("bar").children(h.i(), h.i(), h.i(), h.span("Terminal"), action);
