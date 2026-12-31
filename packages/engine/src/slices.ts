export type Slices<A> = Generator<undefined, A, undefined>;

export const atOnce = <A>(slices: Slices<A>): A => {
  for (;;) {
    const step = slices.next();
    if (step.done === true) {
      return step.value;
    }
  }
};
