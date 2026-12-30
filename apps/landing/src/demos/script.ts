export interface Script {
  readonly waits: readonly number[];
  readonly start: (step: number) => number;
  readonly stop: (step: number) => number;
}

export interface Frame {
  readonly step: number;
  readonly playing: boolean;
}
