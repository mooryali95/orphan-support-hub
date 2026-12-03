type Boxed = { c: string; b: [number, number, number, number] };

/**
 * One marker per country: the world file can hold several shapes under one code (a country and
 * its far territories, such as AU). Markers and their React keys follow the code, so only the
 * largest shape of each code is kept, in the input order.
 */
export function onePerCountry<T extends Boxed>(shapes: readonly T[]): T[] {
  const best = new Map<string, T>();
  for (const s of shapes) {
    const had = best.get(s.c);
    if (!had || s.b[2] * s.b[3] > had.b[2] * had.b[3]) best.set(s.c, s);
  }
  return shapes.filter((s) => best.get(s.c) === s);
}
