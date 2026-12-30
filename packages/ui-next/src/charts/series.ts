import type { Curve } from "./geometry/path.ts";
import type { Values } from "./geometry/stack.ts";

interface Named {
  readonly key: string;
  readonly label: string;
  readonly color: string;
}

export interface LineSeries extends Named {
  readonly kind: "line";
  readonly values: Values;
  readonly width?: number;
  readonly dash?: string | undefined;
  readonly dotted?: boolean;
  readonly opacity?: number;
  readonly curve?: Curve;
  readonly dots?: number;
  readonly bridged?: boolean;
  readonly belowZero?: string;
}

export interface AreaSeries extends Named {
  readonly kind: "area";
  readonly values: Values;
  readonly width?: number;
  readonly stack?: string;
  readonly fill?: number | "fade";
}

export interface RangeSeries extends Named {
  readonly kind: "range";
  readonly low: Values;
  readonly high: Values;
  readonly fill: number;
}

export interface BarSeries extends Named {
  readonly kind: "bar";
  readonly values: Values;
  readonly stack?: string;
  readonly round?: "tip" | "all";
  readonly size?: number | undefined;
  readonly most?: number;
  readonly outlined?: boolean;
  readonly faded?: (index: number) => boolean;
}

export type Series = LineSeries | AreaSeries | RangeSeries | BarSeries;

export type Mark = Pick<Named, "color"> & {
  readonly dash?: string;
  readonly opacity?: number;
  readonly label?: string;
} & (
    | { readonly at: "value"; readonly value: number; readonly stretches?: boolean }
    | { readonly at: "slot"; readonly slot: number; readonly above?: boolean }
  );
