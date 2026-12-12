// Confini dei regni sulla mappa della campagna: ogni esagono di terra va alla città
// più vicina (shared/realms.js: cityTerritory); il colore è quello di chi comanda la
// città (un potere, la signoria di un condottiero, un comune libero). Tinta leggera
// sul territorio e linea colorata lungo i confini. Si ridisegna solo quando cambia
// il padrone di qualche città.
import { center, corners, pixelToHex } from '/shared/hex.js';
import { REALMS, cityTerritory } from '/shared/realms.js';
import { HEROES } from '/shared/heroes.js';
import { cityMaster } from '/shared/campaignRules.js';

export const FREE_COLOR = '#a8a294';
export function masterColor(m) {
  if (m.hero) return HEROES[m.hero]?.palette.accent ?? '#fff';
  if (m.realm) return REALMS[m.realm].color;
  return FREE_COLOR;
}
const masterKey = m => m.hero ? `h:${m.hero}` : m.realm ? `r:${m.realm}` : 'free';

// firma dello stato dei padroni: se non cambia, il livello disegnato resta valido
export function realmSignature(state) {
  return JSON.stringify([state.owners, state.cityRealm]);
}

export function buildRealmLayer(map, state, S, worldW, worldH) {
  const scale = 0.3; // risoluzione ridotta: basta per tinte e linee e costa poca memoria (la mappa è grande)
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(worldW * S * scale); cv.height = Math.ceil(worldH * S * scale);
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  const terr = cityTerritory(map);
  const masters = map.cities.map(c => cityMaster(state, c.id));
  const keyOf = i => terr[i] < 0 ? null : masterKey(masters[terr[i]]);
  const hexPoly = (pts) => { ctx.beginPath(); pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); };
  // tinta del territorio
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    const i = r * map.cols + c;
    if (terr[i] < 0) continue;
    const p = center(c, r, S);
    ctx.fillStyle = masterColor(masters[terr[i]]);
    ctx.globalAlpha = masters[terr[i]].hero ? 0.2 : 0.13;
    hexPoly(corners(p.x, p.y, S + 0.6)); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // confini: per ogni lato dell'esagono, se dall'altra parte c'è un altro padrone
  ctx.lineCap = 'round';
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    const i = r * map.cols + c, k = keyOf(i);
    if (!k) continue;
    const p = center(c, r, S), pts = corners(p.x, p.y, S);
    for (let e = 0; e < 6; e++) {
      const a = pts[e], b = pts[(e + 1) % 6];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const o = pixelToHex(mx + (mx - p.x) * 0.3, my + (my - p.y) * 0.3, S);
      const j = o.col >= 0 && o.row >= 0 && o.col < map.cols && o.row < map.rows ? o.row * map.cols + o.col : -1;
      const other = j >= 0 ? keyOf(j) : null;
      if (other === k) continue;
      // linea colorata leggermente all'interno del proprio territorio (due colori affiancati sul confine)
      const ins = 0.14, lerp = (q) => ({ x: q.x + (p.x - q.x) * ins, y: q.y + (p.y - q.y) * ins });
      const A = lerp(a), B = lerp(b);
      ctx.strokeStyle = 'rgba(20,12,4,0.55)'; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      ctx.strokeStyle = masterColor(masters[terr[i]]); ctx.lineWidth = 3.2;
      if (!other) ctx.setLineDash([5, 4]); // terra di nessuno: tratteggio
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  return { canvas: cv, scale };
}
