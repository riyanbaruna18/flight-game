// Deterministic randomness: one small seeded generator drives the terrain,
// the trees, the clouds and the gusts, so a seed always builds the same
// valley. No Math.random anywhere in the world code.

// Mulberry32: a tiny, well-behaved seeded PRNG.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth interpolation between 0 and 1.
function smooth(t) {
  return t * t * (3 - 2 * t);
}

// 2D value noise on a coarse integer lattice, hashed from the coordinates
// so it needs no stored grid. Returns 0..1.
export function valueNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  function hash(ix, iy) {
    let h = (ix * 374761393 + iy * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  const u = smooth(xf);
  const v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Fractal noise: three octaves of value noise, still 0..1.
export function fbm(x, y) {
  return (
    valueNoise(x, y) * 0.55 +
    valueNoise(x * 2.13 + 7.7, y * 2.13 + 3.1) * 0.3 +
    valueNoise(x * 4.31 + 13.3, y * 4.31 + 9.4) * 0.15
  );
}
