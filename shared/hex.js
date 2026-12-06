// Geometria esagonale: esagoni "pointy-top" con coordinate offset "odd-r".
// Condiviso fra server (Node) e client (browser).

export const SQRT3 = Math.sqrt(3);

export function key(col, row) { return `${col},${row}`; }

export function toCube(col, row) {
  const q = col - (row - (row & 1)) / 2;
  return { q, r: row, s: -q - row };
}

export function fromCube(q, r) {
  return { col: q + (r - (r & 1)) / 2, row: r };
}

export function distance(a, b) {
  const A = toCube(a.col, a.row), B = toCube(b.col, b.row);
  return Math.max(Math.abs(A.q - B.q), Math.abs(A.r - B.r), Math.abs(A.s - B.s));
}

const DIRS = [
  [[+1, 0], [0, -1], [-1, -1], [-1, 0], [-1, +1], [0, +1]], // righe pari
  [[+1, 0], [+1, -1], [0, -1], [-1, 0], [0, +1], [+1, +1]], // righe dispari
];

export function neighbors(col, row, cols, rows) {
  const out = [];
  for (const [dc, dr] of DIRS[row & 1]) {
    const c = col + dc, r = row + dr;
    if (c >= 0 && r >= 0 && c < cols && r < rows) out.push({ col: c, row: r });
  }
  return out;
}

// Centro in pixel di un esagono di "raggio" size.
export function center(col, row, size) {
  return {
    x: size * SQRT3 * (col + 0.5 * (row & 1)) + size * SQRT3 / 2,
    y: size * 1.5 * row + size,
  };
}

export function mapPixelSize(cols, rows, size) {
  return { w: size * SQRT3 * (cols + 0.5), h: size * 1.5 * (rows - 1) + size * 2 };
}

export function pixelToHex(x, y, size) {
  x -= size * SQRT3 / 2; y -= size;
  const qf = (SQRT3 / 3 * x - y / 3) / size;
  const rf = (2 / 3 * y) / size;
  const sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf), s = Math.round(sf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
  return fromCube(q, r);
}

export function corners(cx, cy, size) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 180 * (60 * i - 30);
    pts.push({ x: cx + size * Math.cos(a), y: cy + size * Math.sin(a) });
  }
  return pts;
}

// RNG deterministico (mulberry32) così server e client generano la stessa cosa.
export function rng(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
