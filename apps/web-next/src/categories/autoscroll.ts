export interface Edges {
  readonly top: number;
  readonly bottom: number;
}

const ZONE = 0.2;

const FASTEST = 24;

export const scrollStep = ({ bottom, top }: Edges, y: number): number => {
  const zone = (bottom - top) * ZONE;

  if (zone <= 0) {
    return 0;
  }

  const above = top + zone - y;
  const below = y - (bottom - zone);
  const depth = Math.min(1, Math.max(above, below, 0) / zone);

  return Math.round(depth * FASTEST) * (above > below ? -1 : 1);
};
