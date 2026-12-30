const keys = new WeakMap<object, number>();

let next = 0;

export const keyOf = (value: object): number => {
  let key = keys.get(value);

  if (key === undefined) {
    key = next += 1;
    keys.set(value, key);
  }

  return key;
};
