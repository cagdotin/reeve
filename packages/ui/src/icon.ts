import { Schema } from "effect";
import type { Html } from "effect/ui/html";
import type { IconNode } from "lucide";
import { cn } from "./cn.ts";
import * as ownIcons from "./icons.ts";
import * as reportIcons from "./report-icons.ts";

export type IconData = IconNode;

const isIconData = (value: unknown): value is IconData => Array.isArray(value);

export const IconSchema = Schema.declare(isIconData, { identifier: "IconData" });

const DRAWN = ["path", "circle", "rect", "line", "polyline", "polygon", "ellipse"] as const;

type DrawnTag = (typeof DRAWN)[number];

const isDrawn = (tag: string): tag is DrawnTag => DRAWN.some((drawn) => drawn === tag);

const tagOf = (tag: string): DrawnTag => (isDrawn(tag) ? tag : "path");

const NAMES: ReadonlyMap<IconData, string> = new Map(
  Object.entries({ ...ownIcons, ...reportIcons }).map(([name, icon]) => [icon, name]),
);

export const Icon = <M>(h: Html.H<M>, icon: IconData, className?: string) =>
  h.svg
    .class(cn("lucide", className))
    .attrs({
      "aria-hidden": "true",
      "data-icon": NAMES.get(icon),
      width: "24",
      height: "24",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
    .children(
      icon.map(([tag, attributes]) =>
        h[tagOf(tag)]
          .key(JSON.stringify(attributes))
          .attrs(
            Object.fromEntries(
              Object.entries(attributes).map(([name, value]) => [
                name,
                value === undefined ? undefined : String(value),
              ]),
            ),
          ),
      ),
    );

interface MarkLook {
  readonly class?: string;
  readonly strokeWidth?: string;
}

const mark = <M>(h: Html.H<M>, path: string, { class: className, strokeWidth = "2" }: MarkLook) =>
  h.svg
    .class(className)
    .attrs({
      "aria-hidden": "true",
      width: "24",
      height: "24",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": strokeWidth,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
    .children(h.path.attr("d", path));

export const Tick = <M>(h: Html.H<M>, look: MarkLook = {}) =>
  mark(h, "M5.252 12.7 10.2 18.63 18.748 5.37", look);

export const Dash = <M>(h: Html.H<M>, look: MarkLook = {}) => mark(h, "M5.252 12h13.496", look);
