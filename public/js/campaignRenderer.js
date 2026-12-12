// Disegno della mappa della campagna: rilievo ombreggiato calcolato pixel per pixel
// dal campo geografico condiviso (Alpi, Appennino, mari, laghi), poi fiumi, strade,
// campi, selve, villaggi, città e castelli, griglia esagonale appena visibile.
import { center, corners, neighbors } from '/shared/hex.js';
import { generateCampaignMap, sampleGeo, forestValue, WORLD_W, WORLD_H, fromGeo, LAKES } from '/shared/campaignMap.js';
import { computeRelief, reliefSize, BASE_RES } from './reliefCore.js';
import { pixelToHex } from '/shared/hex.js';

export const CHEX = 26;
// Versione del disegno: aumentala quando cambiano la geografia o il disegno della mappa,
// così i browser scartano la copia in cache e ridisegnano.
export const MAP_VERSION = 4;      // raggio esagono in pixel del mondo
// l'immagine della mappa (dalle Alpi alla Sicilia) si disegna a questa frazione della scala del mondo:
// così pesa come la vecchia mappa del solo Nord; sullo schermo si ingrandisce
export const MAP_PX = 0.62;

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const clamp01 = x => Math.max(0, Math.min(1, x));

const COL = {
  deep: [34, 72, 98], sea: [52, 104, 128], shallow: [92, 146, 152], lagoon: [104, 150, 140], lake: [56, 108, 130],
  beach: [196, 184, 140],
  plain: [124, 146, 78], plainDry: [150, 152, 88], farm: [150, 150, 84], forest: [58, 86, 44], marsh: [104, 118, 84],
  hill: [138, 140, 86], rock: [134, 124, 108], rockDark: [98, 92, 84], snow: [238, 240, 242],
};

function hexPath(ctx, cx, cy, s) {
  const pts = corners(cx, cy, s);
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 6; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

// ---------------------------------------------------------------- rilievo (pixel)
// rilievo calcolato in parallelo da più worker (una fascia di righe ciascuno)
async function renderRelief(map) {
  const { w, h } = reliefSize();
  const px = new Uint8ClampedArray(w * h * 4), Wt = new Uint8Array(w * h);
  const put = (y0, r) => { px.set(r.px, y0 * w * 4); Wt.set(r.wt, y0 * w); };
  const N = Math.max(2, Math.min(8, navigator.hardwareConcurrency || 4));
  const bands = Array.from({ length: N }, (_, k) => [Math.floor(h * k / N), Math.floor(h * (k + 1) / N)]);
  try {
    await Promise.all(bands.map(([y0, y1]) => new Promise((resolve, reject) => {
      const wk = new Worker('/js/reliefWorker.js', { type: 'module' });
      wk.onmessage = e => { put(y0, e.data); wk.terminate(); resolve(); };
      wk.onerror = e => { wk.terminate(); reject(e); };
      wk.postMessage({ y0, y1 });
    })));
  } catch {
    for (const [y0, y1] of bands) put(y0, computeRelief(map, y0, y1)); // senza worker: nella pagina
  }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  const water = document.createElement('canvas'); water.width = w; water.height = h;
  { const wx = water.getContext('2d'), wd = wx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) if (Wt[i]) { wd.data[i * 4 + 3] = 255; }
    wx.putImageData(wd, 0, 0); }
  return { canvas: cv, w, h, Wt, water };
}

// ---------------------------------------------------------------- sprite alberi
function treeSprites() {
  const out = [];
  for (let v = 0; v < 6; v++) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d');
    const conifer = v >= 4;
    x.fillStyle = 'rgba(10,20,5,0.35)'; x.beginPath(); x.ellipse(19, 21, 10, 7, 0, 0, Math.PI * 2); x.fill();
    if (conifer) {
      const g = x.createLinearGradient(8, 0, 24, 0); g.addColorStop(0, '#3e5c34'); g.addColorStop(1, '#1d3019');
      x.fillStyle = g; x.beginPath(); x.moveTo(16, 3); x.lineTo(25, 24); x.lineTo(7, 24); x.closePath(); x.fill();
    } else {
      const hue = 78 + v * 9;
      const g = x.createRadialGradient(12, 11, 1, 16, 16, 11);
      g.addColorStop(0, `hsl(${hue},38%,44%)`); g.addColorStop(1, `hsl(${hue},42%,19%)`);
      x.fillStyle = g; x.beginPath(); x.arc(16, 16, 10, 0, Math.PI * 2); x.fill();
      x.fillStyle = `hsla(${hue},40%,55%,0.35)`; x.beginPath(); x.arc(13, 12, 4, 0, Math.PI * 2); x.fill();
    }
    out.push(c);
  }
  return out;
}

// ---------------------------------------------------------------- render completo
export async function renderCampaign(map = generateCampaignMap()) {
  const S = CHEX, W = Math.ceil(WORLD_W * S), H = Math.ceil(WORLD_H * S), K = MAP_PX;
  const relief = await renderRelief(map);
  const cv = document.createElement('canvas'); cv.width = Math.ceil(W * K); cv.height = Math.ceil(H * K);
  const ctx = cv.getContext('2d');
  ctx.scale(K, K);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(relief.canvas, 0, 0, W, H);
  const rand = (() => { let s = 12345; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296; })();
  const each = fn => { for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) fn(c, r, map.terrain[r * map.cols + c], center(c, r, S), r * map.cols + c); };

  // grana fine (carta/terreno) per non sembrare liscio da vicino
  const grain = document.createElement('canvas'); grain.width = grain.height = 256;
  { const g = grain.getContext('2d'), d = g.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (rand() - 0.5) * 70; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); }
  ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.18;
  ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.restore();

  // campi coltivati: mosaico continuo di appezzamenti, a poderi con orientamenti diversi
  const crops = ['rgba(200,178,96,0.30)', 'rgba(120,142,60,0.26)', 'rgba(150,116,70,0.28)', 'rgba(176,164,82,0.26)', 'rgba(104,128,62,0.24)', 'rgba(0,0,0,0)'];
  const fieldCv = document.createElement('canvas'); fieldCv.width = cv.width; fieldCv.height = cv.height;
  const fx = fieldCv.getContext('2d');
  fx.scale(K, K);
  const isFarm = (c, r) => c >= 0 && r >= 0 && c < map.cols && r < map.rows && ['farmland', 'city'].includes(map.terrain[r * map.cols + c]);
  const EST = S * 2.6;
  for (let ey = -EST; ey < H + EST; ey += EST) for (let ex = -EST; ex < W + EST; ex += EST) {
    const h0 = pixelToHex((ex + EST / 2) / S, (ey + EST / 2) / S, 1);
    if (![h0, ...neighbors(h0.col, h0.row, map.cols, map.rows)].some(h => isFarm(h.col, h.row))) continue;
    fx.save(); fx.translate(ex + EST / 2, ey + EST / 2); fx.rotate((rand() - 0.5) * 1.4);
    const cw = S * (0.3 + rand() * 0.2), ch = S * (0.22 + rand() * 0.18);
    const furrows = new Path2D(), hedges = new Path2D(); // un solo tratto per podere: molto più veloce
    for (let y = -EST * 0.75; y < EST * 0.75; y += ch) {
      let x = -EST * 0.75;
      while (x < EST * 0.75) {
        const fw = cw * (0.6 + rand() * 1.2);
        fx.fillStyle = crops[Math.floor(rand() * crops.length)]; fx.fillRect(x, y, fw, ch);
        if (rand() > 0.5) for (let k = 1.6; k < ch; k += 1.8) { furrows.moveTo(x, y + k); furrows.lineTo(x + fw, y + k); }
        hedges.rect(x, y, fw, ch); // siepi e fossi
        x += fw;
      }
    }
    fx.strokeStyle = 'rgba(70,55,25,0.16)'; fx.lineWidth = 0.5; fx.stroke(furrows);
    fx.strokeStyle = 'rgba(55,72,32,0.32)'; fx.lineWidth = 0.7; fx.stroke(hedges);
    fx.restore();
  }
  // maschera sfumata: niente bordi a forma di esagono, niente campi sull'acqua
  const mask = document.createElement('canvas'); mask.width = cv.width; mask.height = cv.height;
  const mx = mask.getContext('2d');
  mx.scale(K, K);
  { // disegno a bassa risoluzione e un'unica sfocatura
    const q = 4, sm = document.createElement('canvas'); sm.width = Math.ceil(W / q); sm.height = Math.ceil(H / q);
    const sx = sm.getContext('2d'); sx.fillStyle = '#fff';
    each((c, r, t, p) => { if (isFarm(c, r)) { sx.beginPath(); sx.arc((p.x + (rand() - .5) * S * 0.4) / q, (p.y + (rand() - .5) * S * 0.4) / q, S * 0.95 / q, 0, Math.PI * 2); sx.fill(); } });
    mx.filter = `blur(${S * 0.35 * K}px)`; mx.drawImage(sm, 0, 0, W, H); mx.filter = 'none';
  }
  mx.globalCompositeOperation = 'destination-out'; mx.drawImage(relief.water, 0, 0, W, H);
  fx.setTransform(1, 0, 0, 1, 0, 0); fx.globalCompositeOperation = 'destination-in'; fx.drawImage(mask, 0, 0);
  ctx.drawImage(fieldCv, 0, 0, W, H);
  fieldCv.width = mask.width = 1; // libera memoria

  // paludi: pozze e canneti
  each((c, r, t, p) => {
    if (t !== 'marsh') return;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(80,125,140,0.55)';
      ctx.beginPath(); ctx.ellipse(p.x + (rand() - .5) * S * 1.4, p.y + (rand() - .5) * S * 1.2, 2 + rand() * 5, 1.5 + rand() * 2, rand(), 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(50,64,26,0.65)'; ctx.lineWidth = 0.8;
    for (let i = 0; i < 18; i++) { const x = p.x + (rand() - .5) * S * 1.5, y = p.y + (rand() - .5) * S * 1.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - .5) * 2, y - 4); ctx.stroke(); }
  });

  // fiumi: curve morbide, larghezza crescente verso la foce
  const smoothLine = pts => {
    ctx.beginPath(); ctx.moveTo(pts[0].x * S, pts[0].y * S);
    for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i].x * S, pts[i].y * S, (pts[i].x + pts[i + 1].x) / 2 * S, (pts[i].y + pts[i + 1].y) / 2 * S);
    ctx.lineTo(pts.at(-1).x * S, pts.at(-1).y * S);
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const R of map.rivers) {
    const n = R.path.length, chunk = 12;
    for (let s = 0; s < n - 1; s += chunk) {
      const part = R.path.slice(s, Math.min(n, s + chunk + 1));
      const k = 0.45 + 0.55 * (s / n);
      const wd = S * 0.16 * R.w * k + 1.2;
      smoothLine(part); ctx.strokeStyle = 'rgba(70,80,50,0.45)'; ctx.lineWidth = wd + 2.5; ctx.stroke();
      smoothLine(part); ctx.strokeStyle = '#4b7f98'; ctx.lineWidth = wd; ctx.stroke();
      smoothLine(part); ctx.strokeStyle = 'rgba(160,200,215,0.35)'; ctx.lineWidth = Math.max(0.6, wd * 0.3); ctx.stroke();
    }
  }

  // strade sterrate (con ponti dove attraversano i fiumi)
  const roadPts = path => path.map(h => { const p = center(h.col, h.row, 1); return { x: p.x, y: p.y }; });
  for (const [col, wd] of [['rgba(70,55,30,0.55)', S * 0.17], ['#c9b383', S * 0.1]]) {
    ctx.strokeStyle = col; ctx.lineWidth = wd;
    for (const rd of map.roads) { smoothLine(roadPts(rd.path)); ctx.stroke(); }
  }
  ctx.strokeStyle = 'rgba(120,95,55,0.5)'; ctx.lineWidth = 0.8; ctx.setLineDash([3, 4]);
  for (const rd of map.roads) { smoothLine(roadPts(rd.path)); ctx.stroke(); }
  ctx.setLineDash([]);
  each((c, r, t, p, i) => {
    if (!map.road[i] || !map.river[i] || t === 'city' || t === 'castle' || t === 'fortress') return;
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-S * 0.28 + 2, -S * 0.14 + 2, S * 0.56, S * 0.28);
    ctx.fillStyle = '#b3a68e'; ctx.fillRect(-S * 0.28, -S * 0.14, S * 0.56, S * 0.28);
    ctx.fillStyle = '#7d7262'; ctx.fillRect(-S * 0.28, -S * 0.14, S * 0.56, 2); ctx.fillRect(-S * 0.28, S * 0.14 - 2, S * 0.56, 2);
    ctx.restore();
  });

  // selve e boschi di collina/montagna (alberi ordinati per y)
  const sprites = treeSprites();
  const trees = [];
  each((c, r, t, p, i) => {
    const dense = t === 'forest', wood = map.wooded[i];
    if (!dense && !wood) { if ((t === 'plain' || t === 'farmland') && rand() > 0.6) trees.push({ x: p.x + (rand() - .5) * S * 1.4, y: p.y + (rand() - .5) * S * 1.2, s: S * 0.24, v: Math.floor(rand() * 4) }); return; }
    const n = dense ? 30 : 15, mountain = t === 'mountain';
    for (let k = 0; k < n; k++) {
      const x = p.x + (rand() - .5) * S * 1.8, y = p.y + (rand() - .5) * S * 1.6;
      if (forestValue(x / S, y / S) < (dense ? 0.47 : 0.5)) continue;
      trees.push({ x, y, s: S * (0.22 + rand() * 0.1), v: mountain || rand() < 0.15 ? 4 + Math.floor(rand() * 2) : Math.floor(rand() * 4) });
    }
  });
  trees.sort((a, b) => a.y - b.y);
  for (const tr of trees) ctx.drawImage(sprites[tr.v], tr.x - tr.s, tr.y - tr.s, tr.s * 2, tr.s * 2);

  // villaggi
  for (const v of map.villages) {
    const p = center(v.col, v.row, S);
    const n = 3 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) house(ctx, p.x + (rand() - .5) * S * 0.7, p.y + (rand() - .5) * S * 0.6, S * 0.1, rand);
    if (rand() > 0.5) { ctx.fillStyle = '#d8d0bf'; ctx.fillRect(p.x - 1.5, p.y - S * 0.2, 3, 6); } // campanile
  }

  // torri di guardia sui colli e sulle coste
  for (const T of map.towers ?? []) { const p = center(T.col, T.row, S); drawTower(ctx, p.x, p.y, S, T.coast); }
  // città, castelli e fortezze
  for (const C of map.cities) {
    const p = center(C.col, C.row, S);
    if (C.kind === 'castle') drawCastle(ctx, p.x, p.y, S, rand);
    else if (C.kind === 'fortress') drawFortress(ctx, p.x, p.y, S, rand);
    else drawCity(ctx, p.x, p.y, S, C.size, rand);
  }

  // griglia esagonale appena visibile
  ctx.strokeStyle = 'rgba(25,20,10,0.085)'; ctx.lineWidth = 0.9;
  each((c, r, t, p) => { hexPath(ctx, p.x, p.y, S); ctx.stroke(); });

  // nomi: mari, regioni, laghi, città
  const label = (txt, x, y, size, { color = '#f4ead0', italic = false, spacing = 0, alpha = 1, stroke = 'rgba(30,20,10,0.75)', font = 'Cinzel' } = {}) => {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.font = `${italic ? 'italic ' : ''}600 ${size}px ${font}, Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (spacing) ctx.letterSpacing = `${spacing}px`;
    ctx.lineWidth = Math.max(2, size / 6); ctx.strokeStyle = stroke; ctx.lineJoin = 'round';
    ctx.strokeText(txt, x, y); ctx.fillStyle = color; ctx.fillText(txt, x, y);
    ctx.restore();
  };
  const G = (lon, lat) => { const p = fromGeo(lon, lat); return { x: p.x * S, y: p.y * S }; };
  for (const [t, lon, lat, sz] of [['MARE ADRIATICO', 12.75, 44.6, 30], ['MAR LIGURE', 8.6, 43.95, 34], ['MARE ADRIATICO', 15.6, 42.9, 44],
    ['MAR TIRRENO', 12.3, 39.9, 56], ['MAR IONIO', 17.6, 38.2, 48], ['CANALE DI SICILIA', 12.6, 36.95, 26], ['STRETTO DI MESSINA', 16.15, 38.35, 14]]) {
    const p = G(lon, lat); label(t, p.x, p.y, sz, { italic: true, color: 'rgba(210,230,240,0.8)', stroke: 'rgba(20,40,60,0.4)', spacing: 8, font: 'EB Garamond' });
  }
  for (const [t, lon, lat, sz] of [['A L P I', 9.7, 46.15, 40], ['A P P E N N I N O', 10.6, 44.3, 30], ['LOMBARDIA', 9.4, 45.3, 26], ['MARCA VERONESE', 11.5, 45.32, 22],
    ['ROMAGNA', 11.95, 44.2, 22], ['EMILIA', 10.6, 44.88, 24], ['TUSCIA', 10.9, 43.62, 28], ['PIEMONTE', 7.95, 44.95, 22], ['LIGURIA', 8.3, 44.32, 20],
    ['MARCA ANCONITANA', 13.25, 43.35, 22], ['DUCATO DI SPOLETO', 12.85, 42.85, 20], ['PATRIMONIO DI SAN PIETRO', 12.15, 42.2, 20], ['ABRUZZO', 13.95, 42.25, 24],
    ['TERRA DI LAVORO', 14.15, 41.3, 22], ['PRINCIPATO', 15.15, 40.55, 22], ['APULIA', 16.25, 41.05, 30], ['TERRA D\'OTRANTO', 17.8, 40.4, 20], ['BASILICATA', 16.1, 40.35, 22],
    ['CALABRIA', 16.4, 39.15, 30], ['SICILIA', 14.0, 37.45, 40], ['SARDEGNA', 9.05, 40.1, 34], ['CORSICA', 9.1, 42.2, 26], ['FRIULI', 13.2, 46.1, 22],
    ['ISTRIA', 13.95, 45.25, 20], ['DALMAZIA', 16.2, 44.0, 30], ['BOSNIA', 17.6, 44.5, 26], ['UNGHERIA', 17.2, 46.15, 28]]) {
    const p = G(lon, lat); label(t, p.x, p.y, sz, { color: 'rgba(250,240,210,0.5)', stroke: 'rgba(40,30,10,0.25)', spacing: 6 });
  }
  for (const L of LAKES) {
    const m = L.pts[Math.floor(L.pts.length / 2)], p = G(m[0] + 0.07, m[1]);
    if (L.name.includes('Lugano')) continue;
    label(L.name, p.x, p.y, 11, { italic: true, color: 'rgba(220,235,245,0.9)', stroke: 'rgba(20,40,60,0.6)', font: 'EB Garamond' });
  }
  for (const C of map.cities) {
    const p = center(C.col, C.row, S);
    const fort = C.kind !== 'city';
    const sz = C.kind === 'castle' ? 12 : C.kind === 'fortress' ? 13 : 11 + C.size * 2.5;
    label(C.name, p.x, p.y + S * (C.kind === 'castle' ? 0.92 : C.kind === 'fortress' ? 1.05 : 0.62 + C.size * 0.18), sz,
      fort ? { color: '#ffe7b0', italic: C.kind === 'castle' } : {});
  }

  // vignettatura e cornice
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.5, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(30,15,0,0.35)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  return cv;
}

function house(ctx, x, y, s, rand) {
  const w = s * (1.4 + rand()), h = s * (1 + rand() * 0.6), rot = (rand() - .5) * 1.2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-w / 2 + 1.5, -h / 2 + 1.5, w, h);
  const roof = ['#a4553a', '#b4643f', '#8f4a33', '#9c6a4a'][Math.floor(rand() * 4)];
  ctx.fillStyle = roof; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = 'rgba(255,220,180,0.25)'; ctx.fillRect(-w / 2, -h / 2, w, h / 2);
  ctx.strokeStyle = 'rgba(40,20,10,0.6)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
  ctx.restore();
}

function drawCity(ctx, x, y, S, size, rand) {
  const R = S * (0.42 + size * 0.17);
  // borghi fuori le mura
  for (let k = 0; k < 6 + size * 4; k++) { const a = rand() * Math.PI * 2, d = R * (1.05 + rand() * 0.45); house(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.85, S * 0.09, rand); }
  // ombra e mura
  const wallPts = [];
  const n = 9 + size * 2;
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, rr = R * (0.88 + rand() * 0.18); wallPts.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.88 }); }
  const poly = (dx = 0, dy = 0) => { ctx.beginPath(); wallPts.forEach((p, i) => (i ? ctx.lineTo(p.x + dx, p.y + dy) : ctx.moveTo(p.x + dx, p.y + dy))); ctx.closePath(); };
  poly(3, 4); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
  poly(); ctx.fillStyle = '#b8a888'; ctx.fill();
  // tetti fitti
  ctx.save(); poly(); ctx.clip();
  for (let k = 0; k < 40 + size * 40; k++) house(ctx, x + (rand() - .5) * R * 2, y + (rand() - .5) * R * 1.8, S * (0.07 + rand() * 0.03), rand);
  // piazza e cattedrale
  ctx.fillStyle = '#d6c9a8'; ctx.beginPath(); ctx.ellipse(x + R * 0.1, y + R * 0.15, R * 0.22, R * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(x - R * 0.15, y - R * 0.1); ctx.rotate(-0.2);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(-R * 0.3 + 2, -R * 0.1 + 2, R * 0.6, R * 0.2);
  ctx.fillStyle = '#e4dccb'; ctx.fillRect(-R * 0.3, -R * 0.1, R * 0.6, R * 0.2); ctx.fillRect(R * 0.1, -R * 0.2, R * 0.08, R * 0.4);
  ctx.fillStyle = '#8b7d6a'; ctx.fillRect(-R * 0.3, -1, R * 0.6, 2);
  ctx.restore();
  ctx.restore();
  // cinta muraria con torri
  poly(); ctx.strokeStyle = '#6f6556'; ctx.lineWidth = S * 0.09; ctx.stroke();
  poly(); ctx.strokeStyle = '#d8ccb0'; ctx.lineWidth = S * 0.04; ctx.stroke();
  for (const p of wallPts) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(p.x - S * 0.07 + 1.5, p.y - S * 0.07 + 1.5, S * 0.14, S * 0.14);
    ctx.fillStyle = '#cfc2a4'; ctx.fillRect(p.x - S * 0.07, p.y - S * 0.07, S * 0.14, S * 0.14);
    ctx.strokeStyle = '#5e5446'; ctx.lineWidth = 0.7; ctx.strokeRect(p.x - S * 0.07, p.y - S * 0.07, S * 0.14, S * 0.14);
  }
  // torri gentilizie
  for (let k = 0; k < size * 3; k++) {
    const tx = x + (rand() - .5) * R, ty = y + (rand() - .5) * R * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(tx + 1, ty + 2, S * 0.06, S * 0.06 + 3);
    ctx.fillStyle = '#e9dfc8'; ctx.fillRect(tx - 1, ty - 1, S * 0.06, S * 0.06);
  }
}

// castello: rocca su un poggio, mura con quattro torri e mastio
function drawCastle(ctx, x, y, S, rand) {
  const s = S * 0.5;
  // poggio
  const g = ctx.createRadialGradient(x - s * 0.3, y - s * 0.3, s * 0.2, x, y, s * 1.6);
  g.addColorStop(0, 'rgba(170,160,110,0.9)'); g.addColorStop(1, 'rgba(110,100,60,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y + s * 0.1, s * 1.6, s * 1.3, 0, 0, Math.PI * 2); ctx.fill();
  for (let k = 0; k < 3; k++) house(ctx, x + (rand() - .5) * s * 2.6, y + s * (0.9 + rand() * 0.4), S * 0.08, rand);
  // mura
  const w = s * 1.5, h = s * 1.2;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x - w / 2 + 4, y - h / 2 + 5, w, h);
  ctx.fillStyle = '#a89b80'; ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = '#7f745f'; ctx.fillRect(x - w / 2 + 3, y - h / 2 + 3, w - 6, h - 6);
  ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 1.5; ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  // merli
  ctx.fillStyle = '#d9cdb0';
  for (let k = 0; k < 7; k++) { ctx.fillRect(x - w / 2 + k * w / 7 + 1, y - h / 2 - 2, w / 14, 3); ctx.fillRect(x - w / 2 + k * w / 7 + 1, y + h / 2 - 1, w / 14, 3); }
  // mastio
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - s * 0.28 + 3, y - s * 0.38 + 4, s * 0.56, s * 0.66);
  ctx.fillStyle = '#e9dfc6'; ctx.fillRect(x - s * 0.28, y - s * 0.38, s * 0.56, s * 0.66);
  ctx.fillStyle = '#b9ad92'; ctx.fillRect(x - s * 0.28, y + s * 0.12, s * 0.56, s * 0.16);
  ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 1; ctx.strokeRect(x - s * 0.28, y - s * 0.38, s * 0.56, s * 0.66);
  // torri d'angolo
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tx = x + dx * w / 2, ty = y + dy * h / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(tx + 2.5, ty + 3.5, s * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ddd1b4'; ctx.beginPath(); ctx.arc(tx, ty, s * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#8b5a3c'; ctx.beginPath(); ctx.arc(tx, ty, s * 0.12, 0, Math.PI * 2); ctx.fill();
  }
  // porta
  ctx.fillStyle = '#3a2a18'; ctx.fillRect(x - s * 0.12, y + h / 2 - 2, s * 0.24, 4);
}

// fortezza: cinta stellata a bastioni, doppio fossato, cittadella centrale
function drawFortress(ctx, x, y, S, rand) {
  const R = S * 0.82, n = 5;
  const star = (r1, r2, dx = 0, dy = 0) => {
    ctx.beginPath();
    for (let k = 0; k < n * 2; k++) {
      const a = -Math.PI / 2 + k * Math.PI / n, r = k % 2 ? r2 : r1;
      const px = x + dx + Math.cos(a) * r, py = y + dy + Math.sin(a) * r * 0.9;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  };
  // fossato
  star(R * 1.22, R * 0.92); ctx.fillStyle = 'rgba(60,80,70,0.55)'; ctx.fill();
  star(R * 1.08, R * 0.8); ctx.fillStyle = '#8c8a6c'; ctx.fill();
  // bastioni
  star(R, R * 0.66, 4, 5); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  star(R, R * 0.66); ctx.fillStyle = '#b6aa8c'; ctx.fill(); ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 2; ctx.stroke();
  star(R * 0.84, R * 0.56); ctx.fillStyle = '#8f846d'; ctx.fill();
  // cittadella
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - R * 0.3 + 3, y - R * 0.3 + 4, R * 0.6, R * 0.6);
  ctx.fillStyle = '#e4d9bd'; ctx.fillRect(x - R * 0.3, y - R * 0.3, R * 0.6, R * 0.6);
  ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 1.2; ctx.strokeRect(x - R * 0.3, y - R * 0.3, R * 0.6, R * 0.6);
  ctx.fillStyle = '#f3ead4'; ctx.fillRect(x - R * 0.12, y - R * 0.16, R * 0.24, R * 0.3);
  for (let k = 0; k < n; k++) {
    const a = -Math.PI / 2 + k * 2 * Math.PI / n, px = x + Math.cos(a) * R * 0.9, py = y + Math.sin(a) * R * 0.81;
    ctx.fillStyle = '#e0d4b6'; ctx.beginPath(); ctx.arc(px, py, R * 0.1, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 1; ctx.stroke();
  }
  for (let k = 0; k < 4; k++) house(ctx, x + (rand() - .5) * R * 2.4, y + R * (1.15 + rand() * 0.3), S * 0.08, rand);
}

// torre di guardia: torre rotonda in pietra con il tetto, la sua ombra e un fuoco di segnalazione
function drawTower(ctx, x, y, S, coast) {
  const r = S * 0.17, h = S * 0.55;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x + h * 0.45, y + r * 0.6, h * 0.55, r * 0.55, -0.35, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#cfc3a6'; ctx.fillRect(x - r, y - h, r * 2, h);
  ctx.fillStyle = '#9d9178'; ctx.fillRect(x + r * 0.25, y - h, r * 0.75, h);
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI); ctx.fillStyle = '#9d9178'; ctx.fill();
  ctx.fillStyle = '#e8dfca'; ctx.fillRect(x - r * 1.25, y - h - r * 0.4, r * 2.5, r * 0.5);
  for (let k = 0; k < 3; k++) ctx.fillRect(x - r * 1.25 + k * r * 0.95, y - h - r * 0.8, r * 0.55, r * 0.45);
  ctx.strokeStyle = '#3e372c'; ctx.lineWidth = 0.8; ctx.strokeRect(x - r, y - h, r * 2, h);
  ctx.fillStyle = '#2a2016'; ctx.fillRect(x - r * 0.18, y - h * 0.6, r * 0.36, r * 0.6);
  if (coast) { ctx.fillStyle = 'rgba(255,170,60,0.9)'; ctx.beginPath(); ctx.arc(x, y - h - r * 0.9, r * 0.35, 0, Math.PI * 2); ctx.fill(); }
}

export { hexPath };
