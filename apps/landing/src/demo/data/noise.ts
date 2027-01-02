const MODULUS = 2_147_483_647;

const STEPS_THAT_SPREAD_LIKE_KEYS = [48_271, 69_621, 16_807];

export const noise = (key: string): number => {
  let start = 7;
  for (let at = 0; at < key.length; at += 1) {
    start = (start * 131 + (key.codePointAt(at) ?? 0)) % MODULUS;
  }
  return STEPS_THAT_SPREAD_LIKE_KEYS.reduce((n, step) => (n * step) % MODULUS, start) / MODULUS;
};

export const around = (usual: number, varies: number, key: string): number =>
  Math.round(usual * (1 + varies * (noise(key) * 2 - 1)));

export const oneOf = <A>(all: readonly A[], key: string): A | undefined =>
  all[Math.floor(noise(key) * all.length)];
