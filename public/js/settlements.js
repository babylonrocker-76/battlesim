// Città murate e castelli disegnati come vere costruzioni medievali (vista dall'alto):
// cinta con cammino di ronda e merli, torri quadrate, porte fortificate, fossato,
// strade, piazza con pozzo, chiesa romanica con campanile, isolati di case con tetti
// a capanna, orti; per il castello: mastio normanno, cortile, sala, cappella, borgo.
import { center, neighbors } from '/shared/hex.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ geometria
function smoothClosed(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    if (i === 0) ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
  }
  ctx.closePath();
}
// campiona una curva chiusa (catmull-rom) in punti fitti
function sampleClosed(pts, per = 8) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}
function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
const scaleAbout = (pts, c, k) => pts.map(p => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }));
// anello liscio: profilo radiale (raggio medio dei centri per settore angolare), poi smussato
function ringOf(hexes, S, n = 28) {
  const raw = hexes.map(h => center(h.col, h.row, S));
  const c = { x: raw.reduce((a, p) => a + p.x, 0) / raw.length, y: raw.reduce((a, p) => a + p.y, 0) / raw.length };
  const rad = new Array(n).fill(0), cnt = new Array(n).fill(0);
  for (const p of raw) {
    const a = (Math.atan2(p.y - c.y, p.x - c.x) + TAU) % TAU, d = Math.hypot(p.x - c.x, p.y - c.y);
    const i = Math.floor(a / TAU * n) % n; rad[i] += d; cnt[i]++;
  }
  let r = rad.map((v, i) => (cnt[i] ? v / cnt[i] : null));
  for (let i = 0; i < n; i++) if (r[i] == null) { let k = 1; while (r[(i + k) % n] == null && k < n) k++; r[i] = r[(i + k) % n]; }
  for (let pass = 0; pass < 2; pass++) r = r.map((v, i) => (r[(i - 1 + n) % n] + 2 * v + r[(i + 1) % n]) / 4);
  const pts = r.map((v, i) => { const a = (i + 0.5) / n * TAU; return { x: c.x + Math.cos(a) * v, y: c.y + Math.sin(a) * v }; });
  return { pts, c };
}
function distToPolyline(pl, x, y) {
  let best = { d: Infinity, i: 0 };
  pl.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < best.d) best = { d, i }; });
  return best;
}

// ------------------------------------------------------------------ elementi
const ROOFS = {
  tegole: ['#a4502f', '#b05c36', '#94442a', '#b8683e', '#8c3f26'],
  ardesia: ['#6a6862', '#75726a', '#5e5c57'],
  paglia: ['#b89a5a', '#a88a4c', '#c4a866'],
};
// tetto a capanna visto dall'alto, ruotato; la falda a nord-ovest è più chiara
function house(ctx, x, y, w, d, ang, color, opts = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(20,12,4,0.38)'; ctx.fillRect(-w / 2 + 2.2, -d / 2 + 2.6, w, d);
  ctx.fillStyle = color; ctx.fillRect(-w / 2, -d / 2, w, d);
  ctx.fillStyle = 'rgba(255,240,210,0.16)'; ctx.fillRect(-w / 2, -d / 2, w, d / 2);
  ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-w / 2, 0, w, d / 2);
  if (opts.tiles) { // file di coppi
    ctx.strokeStyle = 'rgba(60,20,8,0.25)'; ctx.lineWidth = 0.5;
    for (let k = -w / 2 + 1.5; k < w / 2; k += 1.6) { ctx.beginPath(); ctx.moveTo(k, -d / 2); ctx.lineTo(k, d / 2); ctx.stroke(); }
  }
  ctx.strokeStyle = 'rgba(40,20,8,0.75)'; ctx.lineWidth = 0.6; ctx.strokeRect(-w / 2, -d / 2, w, d);
  ctx.strokeStyle = 'rgba(255,230,200,0.35)'; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
  if (opts.chimney) { ctx.fillStyle = '#6a5a4a'; ctx.fillRect(w / 4, -d / 2 + 1, 1.8, 1.8); }
  ctx.restore();
}
function stoneTower(ctx, x, y, s, ang, opts = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(15,10,5,0.45)'; ctx.fillRect(-s / 2 + 3, -s / 2 + 4, s, s);
  const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
  g.addColorStop(0, '#c9c1ae'); g.addColorStop(1, '#8a8272');
  ctx.fillStyle = g; ctx.fillRect(-s / 2, -s / 2, s, s);
  ctx.strokeStyle = '#4e483e'; ctx.lineWidth = 1; ctx.strokeRect(-s / 2, -s / 2, s, s);
  // merli sul perimetro
  ctx.fillStyle = '#6f685a';
  const m = s / 5;
  for (let i = 0; i < 5; i += 2) for (const [px, py] of [[-s / 2 + i * m, -s / 2], [-s / 2 + i * m, s / 2 - m * 0.7], [-s / 2, -s / 2 + i * m], [s / 2 - m * 0.7, -s / 2 + i * m]]) ctx.fillRect(px, py, m, m * 0.7);
  // piano di copertura
  ctx.fillStyle = opts.roof ?? '#7d7466'; ctx.fillRect(-s * 0.28, -s * 0.28, s * 0.56, s * 0.56);
  ctx.fillStyle = '#3a3128'; ctx.fillRect(-s * 0.07, -s * 0.07, s * 0.14, s * 0.14);
  ctx.restore();
}
function roundTower(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(15,10,5,0.45)'; ctx.beginPath(); ctx.arc(x + 3, y + 4, r, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 1, x, y, r);
  g.addColorStop(0, '#d2cab6'); g.addColorStop(1, '#857d6d');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#4e483e'; ctx.lineWidth = 1; ctx.stroke();
  ctx.setLineDash([r * 0.35, r * 0.35]); ctx.strokeStyle = '#6f685a'; ctx.lineWidth = r * 0.3;
  ctx.beginPath(); ctx.arc(x, y, r * 0.82, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#7d7466'; ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, TAU); ctx.fill();
}
// cinta muraria lungo un tracciato chiuso: fondazione, paramento, cammino di ronda, merli
function curtainWall(ctx, path, W) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.save(); ctx.translate(3, 4); path(); ctx.strokeStyle = 'rgba(15,10,5,0.45)'; ctx.lineWidth = W; ctx.stroke(); ctx.restore();
  path(); ctx.strokeStyle = '#5a5346'; ctx.lineWidth = W + 2; ctx.stroke();
  path(); ctx.strokeStyle = '#b3aa96'; ctx.lineWidth = W; ctx.stroke();
  path(); ctx.strokeStyle = '#8e8676'; ctx.lineWidth = W * 0.42; ctx.stroke();         // cammino di ronda
  path(); ctx.setLineDash([2.2, 2.2]); ctx.strokeStyle = '#6a6355'; ctx.lineWidth = W * 0.9; ctx.globalAlpha = 0.55; ctx.stroke();
  ctx.globalAlpha = 1; ctx.setLineDash([]);
  path(); ctx.strokeStyle = 'rgba(255,250,235,0.35)'; ctx.lineWidth = 0.8; ctx.stroke();
}
function gatehouse(ctx, x, y, ang, S) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const w = S * 0.95, d = S * 0.7;
  ctx.fillStyle = 'rgba(15,10,5,0.45)'; ctx.fillRect(-w / 2 + 3, -d / 2 + 4, w, d);
  const g = ctx.createLinearGradient(0, -d / 2, 0, d / 2); g.addColorStop(0, '#cdc5b2'); g.addColorStop(1, '#8a8272');
  ctx.fillStyle = g; ctx.fillRect(-w / 2, -d / 2, w, d);
  ctx.strokeStyle = '#4e483e'; ctx.lineWidth = 1.2; ctx.strokeRect(-w / 2, -d / 2, w, d);
  ctx.fillStyle = '#2a2018'; ctx.fillRect(-w / 2 - 2, -d * 0.17, w + 4, d * 0.34); // androne
  ctx.fillStyle = '#5a4128'; ctx.fillRect(w / 2 + 1, -d * 0.2, S * 0.35, d * 0.4);   // ponte levatoio
  ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 0.6;
  for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(w / 2 + 1 + k * S * 0.07, -d * 0.2); ctx.lineTo(w / 2 + 1 + k * S * 0.07, d * 0.2); ctx.stroke(); }
  ctx.restore();
  for (const s of [-1, 1]) {
    const tx = x + Math.cos(ang + Math.PI / 2) * s * S * 0.48, ty = y + Math.sin(ang + Math.PI / 2) * s * S * 0.48;
    stoneTower(ctx, tx, ty, S * 0.5, ang);
  }
}
function church(ctx, x, y, S, ang = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const L = S * 2.1, B = S * 0.7, T = S * 1.35;
  const shadow = () => { ctx.fillStyle = 'rgba(15,10,5,0.4)'; ctx.fillRect(-L / 2 + 3, -B / 2 + 4, L, B); ctx.fillRect(L * 0.12 + 3, -T / 2 + 4, B * 0.8, T); };
  shadow();
  const roof = (rx, ry, rw, rh, horiz) => {
    ctx.fillStyle = '#8a8478'; ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = 'rgba(255,250,235,0.22)'; horiz ? ctx.fillRect(rx, ry, rw, rh / 2) : ctx.fillRect(rx, ry, rw / 2, rh);
    ctx.strokeStyle = '#4e483e'; ctx.lineWidth = 0.8; ctx.strokeRect(rx, ry, rw, rh);
    ctx.beginPath(); horiz ? (ctx.moveTo(rx, ry + rh / 2), ctx.lineTo(rx + rw, ry + rh / 2)) : (ctx.moveTo(rx + rw / 2, ry), ctx.lineTo(rx + rw / 2, ry + rh)); ctx.stroke();
  };
  roof(-L / 2, -B / 2, L, B, true);                 // navata
  roof(L * 0.12, -T / 2, B * 0.8, T, false);         // transetto
  ctx.fillStyle = '#8a8478'; ctx.beginPath(); ctx.arc(L / 2, 0, B / 2, -Math.PI / 2, Math.PI / 2); ctx.fill(); ctx.stroke(); // abside
  // campanile
  ctx.fillStyle = 'rgba(15,10,5,0.4)'; ctx.fillRect(-L / 2 - S * 0.34 + 4, -B / 2 - S * 0.1 + 5, S * 0.36, S * 0.36);
  ctx.fillStyle = '#a79f8c'; ctx.fillRect(-L / 2 - S * 0.34, -B / 2 - S * 0.1, S * 0.36, S * 0.36);
  ctx.strokeStyle = '#4e483e'; ctx.strokeRect(-L / 2 - S * 0.34, -B / 2 - S * 0.1, S * 0.36, S * 0.36);
  ctx.beginPath(); ctx.moveTo(-L / 2 - S * 0.34, -B / 2 - S * 0.1); ctx.lineTo(-L / 2 - S * 0.16, -B / 2 + S * 0.08); ctx.lineTo(-L / 2 + S * 0.02, -B / 2 - S * 0.1);
  ctx.moveTo(-L / 2 - S * 0.34, -B / 2 + S * 0.26); ctx.lineTo(-L / 2 - S * 0.16, -B / 2 + S * 0.08); ctx.lineTo(-L / 2 + S * 0.02, -B / 2 + S * 0.26); ctx.stroke();
  ctx.restore();
}
function well(ctx, x, y) {
  ctx.fillStyle = '#7d7466'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1e2a30'; ctx.beginPath(); ctx.arc(x, y, 1.4, 0, TAU); ctx.fill();
}
function street(ctx, pts, w, smooth = true) {
  const draw = () => {
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
      smooth ? ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my) : ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineTo(pts.at(-1).x, pts.at(-1).y);
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  draw(); ctx.strokeStyle = 'rgba(90,75,55,0.6)'; ctx.lineWidth = w + 2; ctx.stroke();
  draw(); ctx.strokeStyle = '#bfae8c'; ctx.lineWidth = w; ctx.stroke();
}

// Case allineate lungo una polilinea, su entrambi i lati, evitando le zone occupate
function lineHouses(ctx, rand, pl, occ, ok, opts) {
  const { gap = 7.5, off = 7, roofs = ROOFS.tegole, wMin = 7, wMax = 11, dMin = 7, dMax = 10 } = opts;
  let acc = 0;
  for (let i = 1; i < pl.length; i++) {
    const a = pl[i - 1], b = pl[i], seg = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    for (let t = acc; t < seg; t += gap + rand() * 1.2) {
      const x = a.x + Math.cos(ang) * t, y = a.y + Math.sin(ang) * t;
      for (const s of [-1, 1]) {
        const d = dMin + rand() * (dMax - dMin), w = Math.max(gap + 0.4, wMin + rand() * (wMax - wMin));
        const hx = x + Math.cos(ang + Math.PI / 2) * s * (off + d / 2), hy = y + Math.sin(ang + Math.PI / 2) * s * (off + d / 2);
        if (!ok(hx, hy) || occ.some(o => Math.hypot(o.x - hx, o.y - hy) < o.r + Math.min(w, d) * 0.42)) continue;
        occ.push({ x: hx, y: hy, r: Math.min(w, d) * 0.42 });
        house(ctx, hx, hy, w, d, ang + (rand() - 0.5) * 0.08, roofs[Math.floor(rand() * roofs.length)], { tiles: roofs === ROOFS.tegole, chimney: rand() > 0.7 });
      }
    }
    acc = 0;
  }
}

// ================================================================== CITTÀ MURATA
function walledCity(ctx, map, rand, S, T) {
  const walls = [], gates = [], cityHex = [];
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    const t = T(c, r);
    if (t === 'wall' || t === 'gate') walls.push({ col: c, row: r });
    if (t === 'gate') gates.push(center(c, r, S));
    if (t === 'city') cityHex.push(center(c, r, S));
  }
  if (walls.length < 6) return;
  const { pts, c } = ringOf(walls, S);
  const ring = sampleClosed(pts, 10);
  const innerPoly = scaleAbout(ring, c, 0.93);
  const isIn = (x, y) => inside(innerPoly, x, y);

  // fossato e terrapieno
  smoothClosed(ctx, scaleAbout(pts, c, 1.13)); ctx.strokeStyle = 'rgba(70,95,80,0.55)'; ctx.lineWidth = S * 0.55; ctx.stroke();
  smoothClosed(ctx, scaleAbout(pts, c, 1.13)); ctx.strokeStyle = 'rgba(90,130,140,0.45)'; ctx.lineWidth = S * 0.3; ctx.stroke();
  // suolo urbano: terra battuta e selciato
  smoothClosed(ctx, pts); ctx.fillStyle = '#a89878'; ctx.fill();
  ctx.save(); smoothClosed(ctx, pts); ctx.clip();
  for (let i = 0; i < 6000; i++) { ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,220,0.10)' : 'rgba(60,45,25,0.10)'; ctx.fillRect(c.x + (rand() - 0.5) * S * 22, c.y + (rand() - 0.5) * S * 20, 1.5, 1.5); }
  // orti e giardini
  for (let i = 0; i < 40; i++) {
    const x = c.x + (rand() - 0.5) * S * 18, y = c.y + (rand() - 0.5) * S * 16;
    if (!isIn(x, y)) continue;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(98,128,58,0.75)' : 'rgba(120,140,70,0.7)';
    ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * 3); ctx.fillRect(-S * 0.5, -S * 0.3, S * (0.6 + rand() * 0.6), S * (0.4 + rand() * 0.4));
    ctx.strokeStyle = 'rgba(60,80,30,0.6)'; ctx.lineWidth = 0.5; for (let k = -S * 0.5; k < S * 0.6; k += 2.5) { ctx.beginPath(); ctx.moveTo(k, -S * 0.3); ctx.lineTo(k, S * 0.3); ctx.stroke(); }
    ctx.restore();
  }
  ctx.restore();

  // strade: via maestra tra le porte, passando per la piazza; vie radiali; via lungo le mura
  const occ = [];
  const piazza = { x: c.x + S * 0.4, y: c.y - S * 0.2 };
  const gw = gates.length >= 2 ? gates.sort((a, b) => a.x - b.x) : [{ x: c.x - S * 6, y: c.y }, { x: c.x + S * 6, y: c.y }];
  const main = [gw[0], { x: (gw[0].x + piazza.x) / 2, y: piazza.y + S * 0.6 }, piazza, { x: (piazza.x + gw.at(-1).x) / 2, y: piazza.y - S * 0.5 }, gw.at(-1)];
  const pomerium = scaleAbout(ring, c, 0.86); pomerium.push(pomerium[0]);
  const north = [piazza, { x: piazza.x - S * 1.2, y: piazza.y - S * 2.5 }, { x: piazza.x - S * 0.4, y: c.y - S * 5.2 }];
  const south = [piazza, { x: piazza.x + S * 1.0, y: piazza.y + S * 2.6 }, { x: piazza.x + S * 0.2, y: c.y + S * 5.3 }];
  const lane1 = [{ x: c.x - S * 3.6, y: c.y - S * 3.2 }, { x: c.x - S * 2.2, y: c.y - S * 1.0 }, { x: c.x - S * 3.4, y: c.y + S * 2.6 }];
  const lane2 = [{ x: c.x + S * 3.2, y: c.y - S * 3.4 }, { x: c.x + S * 2.6, y: c.y - S * 0.4 }, { x: c.x + S * 3.6, y: c.y + S * 3.0 }];
  ctx.save(); smoothClosed(ctx, scaleAbout(pts, c, 1.02)); ctx.clip();
  street(ctx, pomerium, 4); street(ctx, lane1, 3.5); street(ctx, lane2, 3.5);
  street(ctx, north, 5); street(ctx, south, 5); street(ctx, main, 7);
  ctx.restore();
  // piazza con selciato e pozzo
  ctx.save(); ctx.translate(piazza.x, piazza.y); ctx.rotate(0.12);
  const pz = [[-1.6, -0.9], [0.3, -1.15], [1.7, -0.7], [1.5, 0.9], [-0.2, 1.15], [-1.7, 0.7]].map(([x, y]) => ({ x: x * S, y: y * S }));
  ctx.beginPath(); pz.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.fillStyle = '#cbbd9a'; ctx.fill(); ctx.strokeStyle = 'rgba(110,90,60,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.clip();
  for (let yy = -S * 1.3; yy < S * 1.3; yy += 2.6) for (let xx = -S * 1.9 + ((yy / 2.6) & 1) * 1.6; xx < S * 1.9; xx += 3.2) {
    ctx.fillStyle = `rgba(${150 + rand() * 40},${130 + rand() * 30},${95 + rand() * 25},0.55)`; ctx.fillRect(xx, yy, 2.6, 2);
  }
  ctx.restore();
  well(ctx, piazza.x + S * 0.5, piazza.y + S * 0.25);
  occ.push({ x: piazza.x, y: piazza.y, r: S * 1.5 });
  // chiesa sul lato della piazza (orientata est-ovest)
  const ch = { x: piazza.x - S * 0.1, y: piazza.y - S * 2.0 };
  church(ctx, ch.x, ch.y, S);
  occ.push({ x: ch.x, y: ch.y, r: S * 1.2 }, { x: ch.x - S * 1.1, y: ch.y, r: S * 0.6 }, { x: ch.x + S * 1.1, y: ch.y, r: S * 0.6 }, { x: ch.x + S * 0.4, y: ch.y - S * 0.6, r: S * 0.5 }, { x: ch.x + S * 0.4, y: ch.y + S * 0.6, r: S * 0.5 });
  // palazzo comunale con cortile
  const pal = { x: piazza.x + S * 1.9, y: piazza.y + S * 0.9 };
  house(ctx, pal.x, pal.y, S * 0.95, S * 0.6, 0.15, '#8f877a'); stoneTower(ctx, pal.x - S * 0.5, pal.y - S * 0.25, S * 0.3, 0.15);
  occ.push({ x: pal.x, y: pal.y, r: S * 0.6 });
  // isolati di case lungo le strade
  const ok = (x, y) => isIn(x, y) && inside(scaleAbout(ring, c, 0.9), x, y);
  for (const pl of [main, north, south]) lineHouses(ctx, rand, pl, occ, ok, { off: 5, gap: 7 });
  for (const pl of [lane1, lane2]) lineHouses(ctx, rand, pl, occ, ok, { off: 3.5, gap: 7.5 });
  lineHouses(ctx, rand, pomerium, occ, ok, { off: 3, gap: 8, roofs: ROOFS.tegole });
  // riempimento degli isolati
  // isolati: case a schiera con cortili interni e orti, lontane dalle strade
  const streetPts = [main, north, south, lane1, lane2, pomerium].flatMap(pl => {
    const out = [];
    for (let i = 1; i < pl.length; i++) { const a = pl[i - 1], b = pl[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4); for (let k = 0; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n }); }
    return out;
  });
  const nearStreet = (x, y, r) => streetPts.some(p => Math.abs(p.x - x) < r && Math.abs(p.y - y) < r && Math.hypot(p.x - x, p.y - y) < r);
  for (let gy = -S * 11; gy < S * 11; gy += 10) for (let gx = -S * 12; gx < S * 12; gx += 10.5) {
    const blockAng = Math.sin(Math.floor(gx / (S * 2.2)) * 1.7 + Math.floor(gy / (S * 2.2)) * 2.3) * 0.3;
    const x = c.x + gx + (rand() - 0.5) * 1.5, y = c.y + gy + (rand() - 0.5) * 1.5;
    const courtyard = Math.sin(x * 0.09) * Math.cos(y * 0.11) > 0.55; // cortili e orti
    if (!ok(x, y) || rand() < 0.18 || courtyard || nearStreet(x, y, 7.5)) continue;
    const w = 8 + rand() * 2.5, d = 7 + rand() * 2;
    if (occ.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 4.2)) continue;
    occ.push({ x, y, r: 4.2 });
    house(ctx, x, y, w, d, blockAng + (rand() - 0.5) * 0.08, ROOFS.tegole[Math.floor(rand() * 5)], { tiles: true, chimney: rand() > 0.75 });
  }
  // borgo fuori porta
  for (const g of gw) {
    const dir = g.x < c.x ? -1 : 1;
    const out = [{ x: g.x + dir * S * 0.8, y: g.y }, { x: g.x + dir * S * 3.2, y: g.y + (rand() - 0.5) * 4 }];
    lineHouses(ctx, rand, out, occ, (x, y) => !inside(scaleAbout(ring, c, 1.2), x, y), { off: 5, gap: 10, roofs: ROOFS.paglia });
  }
  // cinta, torri, porte
  curtainWall(ctx, () => smoothClosed(ctx, pts), S * 0.42);
  let acc = 0;
  for (let i = 1; i < ring.length; i++) {
    acc += Math.hypot(ring[i].x - ring[i - 1].x, ring[i].y - ring[i - 1].y);
    if (acc < S * 1.55) continue;
    acc = 0;
    if (gw.some(g => Math.hypot(g.x - ring[i].x, g.y - ring[i].y) < S * 1.1)) continue;
    const ang = Math.atan2(ring[(i + 1) % ring.length].y - ring[i - 1].y, ring[(i + 1) % ring.length].x - ring[i - 1].x);
    stoneTower(ctx, ring[i].x, ring[i].y, S * 0.5, ang);
  }
  for (const g of gw) {
    const k = distToPolyline(ring, g.x, g.y);
    const a = ring[(k.i - 2 + ring.length) % ring.length], b = ring[(k.i + 2) % ring.length];
    const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
    gatehouse(ctx, ring[k.i].x, ring[k.i].y, g.x < c.x ? ang + Math.PI : ang, S);
  }
}

// ================================================================== CASTELLO
function castle(ctx, map, rand, S, T) {
  const walls = [], gates = [], keep = [], village = [];
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    const t = T(c, r);
    if (t === 'wall' || t === 'gate') walls.push({ col: c, row: r });
    if (t === 'gate') gates.push(center(c, r, S));
    if (t === 'castle') keep.push(center(c, r, S));
    if (t === 'city') village.push(center(c, r, S));
  }
  if (walls.length < 6) return;
  const { pts, c } = ringOf(walls, S);
  const outer = scaleAbout(pts, c, 1.2);
  const ring = sampleClosed(outer, 10);
  // fossato asciutto e terrapieno attorno alla cinta
  const ditch = scaleAbout(pts, c, 1.42);
  ctx.save(); smoothClosed(ctx, ditch); ctx.strokeStyle = 'rgba(70,52,30,0.55)'; ctx.lineWidth = S * 0.42; ctx.stroke();
  ctx.strokeStyle = 'rgba(40,30,15,0.35)'; ctx.lineWidth = S * 0.18; ctx.stroke();
  smoothClosed(ctx, scaleAbout(pts, c, 1.3)); ctx.fillStyle = 'rgba(150,135,95,0.55)'; ctx.fill(); ctx.restore();
  // borgo ai piedi del castello
  if (village.length) {
    // campi a strisce (openfield) attorno al borgo
    const vc0 = { x: village.reduce((a, p) => a + p.x, 0) / village.length, y: village.reduce((a, p) => a + p.y, 0) / village.length };
    const fieldCols = ['rgba(196,170,96,0.55)', 'rgba(150,160,80,0.5)', 'rgba(120,100,60,0.45)', 'rgba(175,150,85,0.5)'];
    for (let f = 0; f < 7; f++) {
      const a = rand() * TAU, d = S * (3 + rand() * 1.8);
      const fx = vc0.x + Math.cos(a) * d * 1.3, fy = vc0.y + Math.sin(a) * d * 0.8;
      if (Math.hypot(fx - c.x, fy - c.y) < S * 4) continue;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(rand() * 1.2 - 0.6);
      const w = S * (1.6 + rand()), h = S * (1 + rand() * 0.6), n = 5 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) { ctx.fillStyle = fieldCols[Math.floor(rand() * 4)]; ctx.fillRect(-w / 2 + k * w / n, -h / 2, w / n - 1, h); }
      ctx.strokeStyle = 'rgba(70,90,40,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    const v = { x: village.reduce((a, p) => a + p.x, 0) / village.length, y: village.reduce((a, p) => a + p.y, 0) / village.length };
    const g = gates.length ? { x: gates.reduce((a, p) => a + p.x, 0) / gates.length, y: gates.reduce((a, p) => a + p.y, 0) / gates.length } : { x: c.x, y: c.y + S * 2 };
    const track = [g, { x: g.x + S * 1.2, y: g.y + S * 1.4 }, { x: g.x - S * 0.8, y: g.y + S * 2.6 }, v, { x: v.x + S * 0.4, y: v.y + S * 3.5 }];
    street(ctx, track, 5);
    const vroad = [{ x: v.x - S * 3, y: v.y + S * 0.3 }, v, { x: v.x + S * 3, y: v.y - S * 0.2 }];
    street(ctx, vroad, 4);
    const occ = [{ x: v.x, y: v.y, r: S * 0.6 }];
    ctx.fillStyle = '#c4b28e'; ctx.beginPath(); ctx.ellipse(v.x, v.y, S * 0.75, S * 0.5, 0, 0, TAU); ctx.fill();
    well(ctx, v.x, v.y);
    church(ctx, v.x + S * 1.4, v.y - S * 0.9, S * 0.6, 0.1); occ.push({ x: v.x + S * 1.4, y: v.y - S * 0.9, r: S * 0.65 });
    const near = (x, y) => village.some(p => Math.hypot(p.x - x, p.y - y) < S * 1.5);
    for (const pl of [track, vroad]) lineHouses(ctx, rand, pl, occ, near, { off: 4, gap: 9, roofs: ROOFS.paglia });
    for (let i = 0; i < 160; i++) {
      const x = v.x + (rand() - 0.5) * S * 6, y = v.y + (rand() - 0.5) * S * 4;
      if (!near(x, y) || occ.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 6)) continue;
      occ.push({ x, y, r: 5 }); house(ctx, x, y, 8 + rand() * 4, 6 + rand() * 3, rand() * 0.6 - 0.3, ROOFS.paglia[Math.floor(rand() * 3)]);
    }
  }
  // cortile (bailey)
  smoothClosed(ctx, outer); ctx.fillStyle = '#a9997a'; ctx.fill();
  ctx.save(); smoothClosed(ctx, outer); ctx.clip();
  for (let i = 0; i < 900; i++) { ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,220,0.12)' : 'rgba(60,45,25,0.12)'; ctx.fillRect(c.x + (rand() - 0.5) * S * 6, c.y + (rand() - 0.5) * S * 6, 1.4, 1.4); }
  // edifici del cortile: sala, cappella, scuderie, pozzo
  const hall = { x: c.x - S * 1.35, y: c.y + S * 0.9 };
  house(ctx, hall.x, hall.y, S * 1.1, S * 0.45, -0.5, '#7d756a');
  house(ctx, c.x + S * 1.4, c.y + S * 0.7, S * 0.7, S * 0.35, 0.6, '#9c4a2e', { tiles: true });
  house(ctx, c.x + S * 0.4, c.y - S * 1.5, S * 0.9, S * 0.3, 0.05, ROOFS.paglia[0]);
  well(ctx, c.x + S * 0.9, c.y - S * 0.2);
  // magazzini e alloggi addossati alla cinta
  const inner = scaleAbout(pts, c, 1.02);
  inner.forEach((p, i) => {
    if (i % 3 === 0 || gates.some(g => Math.hypot(g.x - p.x, g.y - p.y) < S * 1.3)) return;
    const q = inner[(i + 1) % inner.length];
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, ang = Math.atan2(q.y - p.y, q.x - p.x);
    const len = Math.hypot(q.x - p.x, q.y - p.y) * 0.7;
    house(ctx, mx, my, len, S * 0.26, ang, i % 2 ? '#8a5a3a' : ROOFS.paglia[1], { tiles: i % 2 === 1 });
  });
  // orto e cortile lastricato
  ctx.fillStyle = 'rgba(90,110,50,0.45)'; ctx.fillRect(c.x - S * 0.4, c.y - S * 1.1, S * 0.5, S * 0.35);
  ctx.restore();
  // cinta con torri rotonde e quadrate alternate
  curtainWall(ctx, () => smoothClosed(ctx, outer), S * 0.46);
  outer.forEach((p, i) => {
    const near = gates.some(g => Math.hypot(g.x - p.x, g.y - p.y) < S * 0.9);
    if (near) return;
    if (i % 2) roundTower(ctx, p.x, p.y, S * 0.3);
    else { const q = outer[(i + 1) % outer.length], o = outer[(i - 1 + outer.length) % outer.length]; stoneTower(ctx, p.x, p.y, S * 0.5, Math.atan2(q.y - o.y, q.x - o.x)); }
  });
  if (gates.length) {
    const g = { x: gates.reduce((a, p) => a + p.x, 0) / gates.length, y: gates.reduce((a, p) => a + p.y, 0) / gates.length };
    const k = distToPolyline(ring, g.x, g.y);
    const gp = ring[k.i];
    const ang = Math.atan2(gp.y - c.y, gp.x - c.x);
    gatehouse(ctx, gp.x, gp.y, ang, S);
  }
  // mastio normanno: pianta quadrata con contrafforti e torrette angolari
  const kc = keep.length ? { x: keep.reduce((a, p) => a + p.x, 0) / keep.length, y: keep.reduce((a, p) => a + p.y, 0) / keep.length } : c;
  const K = S * 1.6;
  ctx.save(); ctx.translate(kc.x, kc.y); ctx.rotate(0.08);
  ctx.fillStyle = 'rgba(15,10,5,0.5)'; ctx.fillRect(-K / 2 + 6, -K / 2 + 8, K, K);
  const g = ctx.createLinearGradient(-K / 2, -K / 2, K / 2, K / 2); g.addColorStop(0, '#d8d0bc'); g.addColorStop(1, '#8a8272');
  ctx.fillStyle = g; ctx.fillRect(-K / 2, -K / 2, K, K);
  ctx.strokeStyle = '#4e483e'; ctx.lineWidth = 1.4; ctx.strokeRect(-K / 2, -K / 2, K, K);
  // contrafforti
  ctx.fillStyle = '#a49c89';
  for (const s of [-0.17, 0.17]) { ctx.fillRect(s * K - 2, -K / 2 - 3, 4, 3); ctx.fillRect(s * K - 2, K / 2, 4, 3); ctx.fillRect(-K / 2 - 3, s * K - 2, 3, 4); ctx.fillRect(K / 2, s * K - 2, 3, 4); }
  // tetto a padiglione in piombo
  const R = K * 0.36;
  const tri = (ax, ay, bx, by, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ax, ay); ctx.lineTo(bx, by); ctx.closePath(); ctx.fill(); };
  tri(-R, -R, R, -R, '#8c939a'); tri(R, -R, R, R, '#5f666d'); tri(R, R, -R, R, '#4f565c'); tri(-R, R, -R, -R, '#7a8188');
  ctx.strokeStyle = '#2e3236'; ctx.lineWidth = 0.7; ctx.strokeRect(-R, -R, 2 * R, 2 * R);
  ctx.beginPath(); ctx.moveTo(-R, -R); ctx.lineTo(R, R); ctx.moveTo(R, -R); ctx.lineTo(-R, R); ctx.stroke();
  // merlatura e torrette
  ctx.fillStyle = '#6f685a';
  for (let k = -K / 2; k < K / 2; k += 4.5) { ctx.fillRect(k, -K / 2, 2.4, 2); ctx.fillRect(k, K / 2 - 2, 2.4, 2); ctx.fillRect(-K / 2, k, 2, 2.4); ctx.fillRect(K / 2 - 2, k, 2, 2.4); }
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) stoneTower(ctx, sx * K / 2, sy * K / 2, S * 0.3, 0);
  // stendardo
  ctx.fillStyle = '#3a2a18'; ctx.fillRect(-0.6, -R - 9, 1.2, 9);
  ctx.fillStyle = '#b02a2a'; ctx.beginPath(); ctx.moveTo(0.6, -R - 9); ctx.lineTo(9, -R - 7); ctx.lineTo(0.6, -R - 5); ctx.fill();
  ctx.restore();
}

export function drawSettlements(ctx, map, rand, S) {
  const T = (c, r) => map.terrain[r * map.cols + c];
  if (map.scenario === 'citta_murata') walledCity(ctx, map, rand, S, T);
  if (map.scenario === 'castello') castle(ctx, map, rand, S, T);
}
export { house, ROOFS };
