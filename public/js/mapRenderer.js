// Disegno della mappa: terreno pre-renderizzato (dettagliato, esagoni appena
// visibili) + livello dinamico con unità, evidenziazioni e animazioni.
import { center, corners, mapPixelSize, neighbors, rng, key } from '/shared/hex.js';
import { typeInfo } from '/shared/troops.js';
import { tokenImage } from './tokens.js';

export const HEX = 30;   // raggio esagono in pixel logici
export const SCALE = 2;  // super-sampling per nitidezza

const BASE = {
  grass: '#7c9a4c', field: '#a99a55', road: '#8f9a55', forest: '#56743a', hill: '#94905a',
  marsh: '#62774a', river: '#4d7f9c', ford: '#6f9eb0', bridge: '#4d7f9c', wall: '#8b8a68',
  gate: '#8b8a68', city: '#9e9374', castle: '#8f897a',
};

function jitter(hex, rand, amt = 10) {
  const n = parseInt(hex.slice(1), 16);
  const d = () => Math.round((rand() - 0.5) * amt);
  const r = Math.min(255, Math.max(0, (n >> 16) + d()));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) + d()));
  const b = Math.min(255, Math.max(0, (n & 255) + d()));
  return `rgb(${r},${g},${b})`;
}

function hexPath(ctx, cx, cy, s) {
  const pts = corners(cx, cy, s);
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 6; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

export function renderTerrain(map) {
  const S = HEX;
  const { w, h } = mapPixelSize(map.cols, map.rows, S);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * SCALE); cv.height = Math.ceil(h * SCALE);
  const ctx = cv.getContext('2d');
  ctx.scale(SCALE, SCALE);
  const rand = rng(map.seed ^ 0x5eed);
  const T = (c, r) => map.terrain[r * map.cols + c];
  const each = fn => { for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) fn(c, r, T(c, r), center(c, r, S)); };

  // 1. base sfumata
  const base = document.createElement('canvas'); base.width = cv.width; base.height = cv.height;
  const b = base.getContext('2d'); b.scale(SCALE, SCALE);
  b.fillStyle = BASE.grass; b.fillRect(0, 0, w, h);
  each((c, r, t, p) => { b.fillStyle = jitter(BASE[t], rand, 14); hexPath(b, p.x, p.y, S * 1.08); b.fill(); });
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = `blur(${S * 0.45 * SCALE}px)`;
  ctx.drawImage(base, 0, 0);
  ctx.filter = 'none';
  ctx.restore();

  // 2. grana del terreno
  for (let i = 0; i < w * h / 18; i++) {
    const x = rand() * w, y = rand() * h, l = rand() > 0.5;
    ctx.fillStyle = l ? 'rgba(255,255,220,0.07)' : 'rgba(20,30,0,0.08)';
    ctx.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
  }
  // ciuffi d'erba
  ctx.strokeStyle = 'rgba(40,60,20,0.25)'; ctx.lineWidth = 0.8;
  each((c, r, t, p) => {
    if (t !== 'grass' && t !== 'hill') return;
    for (let i = 0; i < 6; i++) {
      const x = p.x + (rand() - 0.5) * S * 1.5, y = p.y + (rand() - 0.5) * S * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 1.5, y - 3); ctx.moveTo(x, y); ctx.lineTo(x + 1.5, y - 3.2); ctx.stroke();
    }
  });

  // 3. campi coltivati: solchi
  each((c, r, t, p) => {
    if (t !== 'field') return;
    ctx.save(); hexPath(ctx, p.x, p.y, S * 1.02); ctx.clip();
    const ang = ((c >> 2) + (r >> 2)) % 2 ? 0.4 : -0.9;
    ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(90,70,30,0.35)'; ctx.lineWidth = 1.2;
    for (let k = -S * 1.2; k < S * 1.2; k += 4.5) { ctx.beginPath(); ctx.moveTo(-S * 1.2, k); ctx.lineTo(S * 1.2, k); ctx.stroke(); }
    ctx.restore();
  });

  // 4. colline: ombreggiatura
  each((c, r, t, p) => {
    if (t !== 'hill') return;
    const g = ctx.createRadialGradient(p.x - S * 0.3, p.y - S * 0.3, 2, p.x, p.y, S * 1.2);
    g.addColorStop(0, 'rgba(255,240,190,0.28)'); g.addColorStop(0.6, 'rgba(120,100,50,0.08)'); g.addColorStop(1, 'rgba(60,40,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,40,0.25)'; ctx.lineWidth = 1;
    for (const k of [0.45, 0.8]) { ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, S * k, S * k * 0.7, 0, 0, Math.PI * 2); ctx.stroke(); }
  });

  // 5. palude
  each((c, r, t, p) => {
    if (t !== 'marsh') return;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(70,110,130,0.45)';
      ctx.beginPath(); ctx.ellipse(p.x + (rand() - .5) * S * 1.2, p.y + (rand() - .5) * S, 3 + rand() * 5, 2 + rand() * 2, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,60,20,0.6)'; ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) { const x = p.x + (rand() - .5) * S * 1.4, y = p.y + (rand() - .5) * S * 1.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - .5) * 3, y - 6); ctx.stroke(); }
  });

  // 6. fiume: linea morbida attraverso i centri dell'acqua, riga per riga
  const water = t => t === 'river' || t === 'ford' || t === 'bridge';
  const pts = [];
  for (let r = 0; r < map.rows; r++) {
    const xs = [];
    for (let c = 0; c < map.cols; c++) if (water(T(c, r))) xs.push(center(c, r, S).x);
    if (xs.length) pts.push({ x: xs.reduce((a, v) => a + v, 0) / xs.length, y: center(0, r, S).y });
  }
  if (pts.length > 1) {
    pts.unshift({ x: pts[0].x, y: -S }); pts.push({ x: pts.at(-1).x, y: h + S });
    const curve = () => {
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ctx.lineTo(pts.at(-1).x, pts.at(-1).y);
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    curve(); ctx.strokeStyle = 'rgba(80,70,40,0.55)'; ctx.lineWidth = S * 2.3; ctx.stroke();
    curve(); ctx.strokeStyle = '#4a7c99'; ctx.lineWidth = S * 1.95; ctx.stroke();
    curve(); ctx.strokeStyle = '#5a90ad'; ctx.lineWidth = S * 1.1; ctx.stroke();
    // riflessi
    ctx.strokeStyle = 'rgba(220,240,255,0.35)'; ctx.lineWidth = 1;
    for (let i = 0; i < pts.length * 4; i++) {
      const k = Math.floor(rand() * (pts.length - 1)), p = pts[k];
      const x = p.x + (rand() - .5) * S * 1.3, y = p.y + rand() * S * 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 3, y - 2, x + 7, y); ctx.stroke();
    }
  }
  // guadi: acqua bassa, sabbia e sassi
  each((c, r, t, p) => {
    if (t !== 'ford') return;
    ctx.fillStyle = 'rgba(200,190,140,0.45)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, S * 1.1, S * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = rand() > .5 ? '#8c8a7a' : '#a8a594';
      ctx.beginPath(); ctx.ellipse(p.x + (rand() - .5) * S * 1.6, p.y + (rand() - .5) * S, 1.5 + rand() * 2.5, 1.2 + rand() * 1.5, rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
  });

  // 7. strade
  const roadish = t => t === 'road' || t === 'gate' || t === 'bridge';
  ctx.lineCap = 'round';
  for (const [col, width] of [['rgba(90,70,40,0.5)', S * 0.55], ['#bca77a', S * 0.42]]) {
    ctx.strokeStyle = col; ctx.lineWidth = width;
    each((c, r, t, p) => {
      if (!roadish(t)) return;
      for (const n of neighbors(c, r, map.cols, map.rows)) {
        if (!roadish(T(n.col, n.row)) && !(t === 'gate' && T(n.col, n.row) === 'city')) continue;
        const q = center(n.col, n.row, S);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo((p.x + q.x) / 2, (p.y + q.y) / 2); ctx.stroke();
      }
      if (c === 0 || c === map.cols - 1) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(c === 0 ? 0 : w, p.y); ctx.stroke(); }
    });
  }
  // ponte di pietra
  each((c, r, t, p) => {
    if (t !== 'bridge') return;
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-S * 1.05 + 3, -S * 0.42 + 4, S * 2.1, S * 0.84);
    ctx.fillStyle = '#a39883'; ctx.fillRect(-S * 1.05, -S * 0.42, S * 2.1, S * 0.84);
    ctx.fillStyle = '#7e7462'; ctx.fillRect(-S * 1.05, -S * 0.42, S * 2.1, 3); ctx.fillRect(-S * 1.05, S * 0.42 - 3, S * 2.1, 3);
    ctx.strokeStyle = 'rgba(60,50,40,0.4)'; ctx.lineWidth = 0.7;
    for (let x = -S; x < S; x += 5) { ctx.beginPath(); ctx.moveTo(x, -S * 0.38); ctx.lineTo(x, S * 0.38); ctx.stroke(); }
    ctx.restore();
  });

  // 8. abitato: case
  const house = (x, y, ww, hh, ang, roof) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-ww / 2 + 2, -hh / 2 + 2, ww, hh);
    ctx.fillStyle = roof; ctx.fillRect(-ww / 2, -hh / 2, ww, hh);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-ww / 2, 0, ww, hh / 2);
    ctx.strokeStyle = 'rgba(40,20,10,0.6)'; ctx.lineWidth = 0.7; ctx.strokeRect(-ww / 2, -hh / 2, ww, hh);
    ctx.beginPath(); ctx.moveTo(-ww / 2, 0); ctx.lineTo(ww / 2, 0); ctx.stroke();
    ctx.restore();
  };
  const roofs = ['#9c4a2e', '#a85a35', '#8a3e26', '#7d6a55', '#b0653d'];
  each((c, r, t, p) => {
    if (t !== 'city') return;
    const n = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const ang = ((c + r) % 3 === 0 ? Math.PI / 3 : 0) + (rand() - .5) * 0.15;
      house(p.x + (rand() - .5) * S * 1.0, p.y + (i - n / 2) * S * 0.45 + (rand() - .5) * 3, 9 + rand() * 6, 6 + rand() * 3,
        ang, roofs[Math.floor(rand() * roofs.length)]);
    }
  });
  if (map.scenario === 'citta_murata') { // chiesa al centro
    const p = center(Math.floor(map.cols / 2), Math.floor(map.rows / 2) - 2, S);
    house(p.x, p.y, 26, 12, 0, '#6e6a62'); house(p.x + 11, p.y, 8, 8, 0, '#5e5a52');
  }

  // 9. mura, torri, porte
  const walled = t => t === 'wall' || t === 'gate';
  ctx.lineCap = 'round';
  for (const [col, width] of [['rgba(0,0,0,0.35)', S * 0.62], ['#77736a', S * 0.5], ['#a29d90', S * 0.3]]) {
    ctx.strokeStyle = col; ctx.lineWidth = width;
    each((c, r, t, p) => {
      if (!walled(t)) return;
      for (const n of neighbors(c, r, map.cols, map.rows)) {
        if (!walled(T(n.col, n.row))) continue;
        const q = center(n.col, n.row, S);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
    });
  }
  // merli
  ctx.fillStyle = '#5e5a52';
  each((c, r, t, p) => {
    if (t !== 'wall') return;
    if ((c + r) % 2 === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, S * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8d887c'; ctx.beginPath(); ctx.arc(p.x, p.y, S * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5e5a52'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#6f6a60'; ctx.beginPath(); ctx.arc(p.x, p.y, S * 0.22, 0, Math.PI * 2); ctx.fill();
    }
  });
  each((c, r, t, p) => {
    if (t !== 'gate') return;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(p.x - S * 0.55 + 3, p.y - S * 0.55 + 3, S * 1.1, S * 1.1);
    ctx.fillStyle = '#958f82'; ctx.fillRect(p.x - S * 0.55, p.y - S * 0.55, S * 1.1, S * 1.1);
    ctx.strokeStyle = '#5e5a52'; ctx.lineWidth = 1.5; ctx.strokeRect(p.x - S * 0.55, p.y - S * 0.55, S * 1.1, S * 1.1);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(p.x - S * 0.18, p.y - S * 0.55, S * 0.36, S * 1.1);
  });
  // castello: mastio
  const castleHexes = []; each((c, r, t, p) => { if (t === 'castle') castleHexes.push(p); });
  if (castleHexes.length) {
    ctx.fillStyle = 'rgba(160,150,130,0.6)';
    for (const p of castleHexes) { hexPath(ctx, p.x, p.y, S); ctx.fill(); }
    const cx = castleHexes.reduce((a, p) => a + p.x, 0) / castleHexes.length;
    const cy = castleHexes.reduce((a, p) => a + p.y, 0) / castleHexes.length;
    const k = S * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(cx - k + 5, cy - k + 6, k * 2, k * 2);
    ctx.fillStyle = '#9d978a'; ctx.fillRect(cx - k, cy - k, k * 2, k * 2);
    ctx.strokeStyle = '#5a564e'; ctx.lineWidth = 2; ctx.strokeRect(cx - k, cy - k, k * 2, k * 2);
    ctx.fillStyle = '#7f7a6e'; ctx.fillRect(cx - k * 0.6, cy - k * 0.6, k * 1.2, k * 1.2);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.fillStyle = '#a8a294'; ctx.beginPath(); ctx.arc(cx + dx * k, cy + dy * k, S * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a564e'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.fillStyle = '#b02a2a'; ctx.fillRect(cx - 1, cy - k * 0.9, 2, k * 0.6); // stendardo
    ctx.beginPath(); ctx.moveTo(cx + 1, cy - k * 0.9); ctx.lineTo(cx + 9, cy - k * 0.8); ctx.lineTo(cx + 1, cy - k * 0.7); ctx.fill();
  }

  // 10. boschi (alberi ordinati per y per la sovrapposizione)
  const trees = [];
  each((c, r, t, p) => {
    if (t !== 'forest') return;
    for (let i = 0; i < 8; i++) trees.push({ x: p.x + (rand() - .5) * S * 1.7, y: p.y + (rand() - .5) * S * 1.5, r: S * (0.22 + rand() * 0.16), g: rand() });
  });
  // alberi sparsi nella campagna
  each((c, r, t, p) => { if ((t === 'grass' || t === 'hill') && rand() > 0.93) trees.push({ x: p.x + (rand() - .5) * S, y: p.y + (rand() - .5) * S, r: S * 0.2, g: rand() }); });
  trees.sort((a, b) => a.y - b.y);
  for (const tr of trees) {
    ctx.fillStyle = 'rgba(15,25,5,0.35)'; ctx.beginPath(); ctx.arc(tr.x + 3, tr.y + 4, tr.r, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(tr.x - tr.r * 0.35, tr.y - tr.r * 0.35, 1, tr.x, tr.y, tr.r);
    const hue = 85 + tr.g * 35;
    g.addColorStop(0, `hsl(${hue},35%,42%)`); g.addColorStop(1, `hsl(${hue},40%,20%)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2); ctx.fill();
  }

  // 11. griglia esagonale appena visibile
  ctx.strokeStyle = 'rgba(30,25,10,0.10)'; ctx.lineWidth = 0.8;
  each((c, r, t, p) => { hexPath(ctx, p.x, p.y, S); ctx.stroke(); });

  // 12. vignettatura
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(20,10,0,0.4)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  return cv;
}

// ------------------------------------------------------------------ dinamico
export const SIDE_COLOR = { red: '#a3242a', blue: '#23488f' };

// view.cam = { zoom, ox, oy, dpr }: trasformazione mondo (pixel logici della mappa) -> schermo
export function drawFrame(ctx, terrainCanvas, view) {
  const S = HEX, cam = view.cam;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#15100b'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const k = cam.dpr * cam.zoom;
  ctx.setTransform(k, 0, 0, k, cam.dpr * cam.ox, cam.dpr * cam.oy);
  ctx.imageSmoothingQuality = 'high';
  ctx.shadowColor = '#000'; ctx.shadowBlur = 30;
  ctx.drawImage(terrainCanvas, 0, 0, terrainCanvas.width / SCALE, terrainCanvas.height / SCALE);
  ctx.shadowBlur = 0;

  // zone di schieramento all'inizio
  if (view.showDeploy) for (const side of ['red', 'blue']) {
    ctx.fillStyle = side === 'red' ? 'rgba(163,36,42,0.10)' : 'rgba(35,72,143,0.10)';
    for (const hx of view.map.deploy[side]) { const p = center(hx.col, hx.row, S); hexPath(ctx, p.x, p.y, S); ctx.fill(); }
  }
  // movimento possibile
  if (view.reach) {
    ctx.fillStyle = 'rgba(255,245,200,0.22)'; ctx.strokeStyle = 'rgba(255,245,200,0.5)'; ctx.lineWidth = 1;
    for (const hx of view.reach) { const p = center(hx.col, hx.row, S); hexPath(ctx, p.x, p.y, S * 0.92); ctx.fill(); ctx.stroke(); }
  }
  if (view.hover) {
    const p = center(view.hover.col, view.hover.row, S);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5; hexPath(ctx, p.x, p.y, S * 0.96); ctx.stroke();
  }

  const targets = new Map((view.targets ?? []).map(t => [t.id, t]));
  for (const u of view.units) {
    const alive = u.men.filter(h => h > 0).length;
    if (!alive) continue;
    const info = typeInfo(u.type);
    const p = center(u.col, u.row, S);
    const R = S * 0.7;
    const spent = u.side === view.active && u.moved && u.attacked;
    ctx.globalAlpha = spent ? 0.9 : 1;
    if (view.selectedId === u.id) {
      ctx.fillStyle = 'rgba(255,215,100,0.5)'; ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.08, 0, Math.PI * 2); ctx.fill();
    }
    // pedina illustrata (gettone SVG in cache); ripiego sul disco colorato finché l'immagine non è pronta
    const hero = u.type === 'comandante';
    const img = tokenImage(u.type, u.side, hero);
    const D = hero ? S * 2.15 : S * 1.84;
    if (img) {
      if (spent) ctx.filter = 'grayscale(.6) brightness(.85)';
      ctx.drawImage(img, p.x - D / 2, p.y - D / 2 - (hero ? 2 : 0), D, D);
      ctx.filter = 'none';
    } else {
      ctx.fillStyle = SIDE_COLOR[u.side]; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.font = `${S * 0.66}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.fillText(info.icon, p.x, p.y + 1);
    }
    // anello forza (uomini vivi)
    const RR = D / 2 + 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, RR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = alive / u.men.length > 0.5 ? '#7fd36b' : alive / u.men.length > 0.25 ? '#e8c23a' : '#e2483a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, RR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * alive / u.men.length); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // numero uomini
    ctx.font = `bold ${S * 0.36}px Georgia`;
    const bx = p.x + D * 0.36, by = p.y + D * 0.36;
    ctx.fillStyle = '#1c1510'; ctx.strokeStyle = '#c9962e'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(bx, by, S * 0.27, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f5e7bd'; ctx.fillText(String(alive), bx, by + 0.5);
    ctx.globalAlpha = 1;
    if (targets.has(u.id)) {
      const t = targets.get(u.id);
      ctx.strokeStyle = t.ranged ? '#ffb347' : '#ff4040'; ctx.lineWidth = 2.5; ctx.setLineDash(t.ranged ? [5, 4] : []);
      ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.05, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // animazioni di combattimento
  const now = performance.now();
  for (const fx of view.effects) {
    const k = (now - fx.start) / fx.dur;
    if (k > 1) continue;
    const a = center(fx.from.col, fx.from.row, S), b = center(fx.to.col, fx.to.row, S);
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = fx.ranged ? '#ffe9a0' : '#ff5a3a'; ctx.lineWidth = 3; ctx.setLineDash(fx.ranged ? [6, 6] : []);
    ctx.beginPath(); ctx.moveTo(a.x, a.y);
    if (fx.ranged) ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - 40, b.x, b.y); else ctx.lineTo(b.x, b.y);
    ctx.stroke(); ctx.setLineDash([]);
    ctx.font = `bold ${S * 0.6}px Georgia`; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.strokeText(fx.text, b.x, b.y - S - k * 25); ctx.fillText(fx.text, b.x, b.y - S - k * 25);
    ctx.globalAlpha = 1;
  }
}

export { key };
