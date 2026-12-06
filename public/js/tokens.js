// Pedine della mappa: gettoni illustrati in SVG (uno per tipo di truppa e schieramento),
// convertiti in immagini e messi in cache per il disegno su canvas.
import { EMBLEMS, DEFS, TROOP_STYLE, METAL } from './troopArt.js';

export const SIDE_ENAMEL = {
  red:  { e1: '#e0484a', e2: '#8e1418', e3: '#4a0608', light: '#ffb0a8' },
  blue: { e1: '#4f86e0', e2: '#1d3f86', e3: '#0b1d48', light: '#b8d0ff' },
};

// Cavaliere d'oro a cavallo (box 100x100), con gualdrappa e pennone nei colori dello schieramento
function goldKnight(side) {
  const e = SIDE_ENAMEL[side];
  return `
  <g stroke="#5a3a06" stroke-width="1.1" stroke-linejoin="round">
    <path d="M14,58 C8,62 8,72 12,78 C14,70 16,66 20,63Z" fill="url(#kgold)"/>
    <path d="M30,70 L24,92 L30,92 L36,74Z" fill="url(#kgoldD)"/>
    <path d="M40,72 L42,94 L48,94 L46,73Z" fill="url(#kgoldD)"/>
    <path d="M62,70 L70,90 L76,88 L68,68Z" fill="url(#kgold)"/>
    <path d="M70,66 L86,80 L90,75 L74,62Z" fill="url(#kgold)"/>
    <ellipse cx="46" cy="62" rx="28" ry="13" fill="url(#kgold)"/>
    <path d="M64,58 C70,48 74,40 78,30 L84,28 C88,30 94,36 95,42 C95,46 92,47 88,45 L82,42 C78,50 76,58 72,66Z" fill="url(#kgold)"/>
    <path d="M80,29 L82,22 L85,28Z" fill="url(#kgold)"/>
    <path d="M22,56 C30,50 60,50 70,56 L72,72 C60,78 34,78 22,72Z" fill="${e.e2}" stroke="#f5d675" stroke-width="1.6"/>
    <path d="M24,70 L28,76 L32,70 L36,76 L40,70 L44,76 L48,70 L52,76 L56,70 L60,76 L64,70 L68,74" fill="none" stroke="#f5d675" stroke-width="1.2"/>
    <circle cx="46" cy="63" r="4.5" fill="#f5d675"/><path d="M46,59.5 L47.2,62 L49.8,62 L47.7,63.6 L48.5,66.3 L46,64.7 L43.5,66.3 L44.3,63.6 L42.2,62 L44.8,62Z" fill="${e.e2}" stroke="none"/>
    <path d="M40,50 L40,30 C40,24 54,24 54,30 L54,52Z" fill="url(#kgold)"/>
    <path d="M38,22 C38,12 56,12 56,22 L56,30 L38,30Z" fill="url(#kgold)"/>
    <rect x="39" y="22" width="16" height="2.6" fill="#2a1a04" stroke="none"/>
    <path d="M47,12 C44,4 52,0 58,6 C52,6 50,8 47,12Z" fill="${e.e1}"/>
    <path d="M30,34 H44 V46 C44,52 40,56 37,58 C34,56 30,52 30,46Z" fill="${e.e2}" stroke="#f5d675" stroke-width="1.5"/>
    <path d="M37,36 V56 M31,44 H43" stroke="#f5d675" stroke-width="1.6"/>
  </g>
  <path d="M42,46 L98,6" stroke="#5a3a06" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M42,46 L98,6" stroke="url(#kgold)" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M86,14 L98,22 L84,22 L90,18Z" fill="${e.e1}" stroke="#5a3a06" stroke-width=".8"/>
  <path d="M60,18 C64,14 68,12 72,13" stroke="#fff8d0" stroke-width="1.5" fill="none" opacity=".7"/>`;
}

export function tokenSVG(type, side, { hero = false } = {}) {
  const e = SIDE_ENAMEL[side];
  const st = TROOP_STYLE[type] ?? TROOP_STYLE.arciere;
  const m = hero ? METAL.gold : METAL[st.tier];
  const studs = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return `<circle cx="${(60 + Math.cos(a) * 51).toFixed(1)}" cy="${(60 + Math.sin(a) * 51).toFixed(1)}" r="2.1" fill="url(#rim)" stroke="#0006" stroke-width=".4"/>`;
  }).join('');
  const emblem = hero ? goldKnight(side) : (EMBLEMS[type] ?? EMBLEMS.arciere)();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">
  <defs>${DEFS}
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.m1}"/><stop offset=".45" stop-color="${m.m2}"/><stop offset=".55" stop-color="${m.m1}"/><stop offset="1" stop-color="${m.m3}"/></linearGradient>
    <radialGradient id="enamel" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="${e.e1}"/><stop offset=".7" stop-color="${e.e2}"/><stop offset="1" stop-color="${e.e3}"/></radialGradient>
    <radialGradient id="field" cx="45%" cy="38%" r="70%"><stop offset="0" stop-color="${hero ? '#3a2a10' : st.bg2}"/><stop offset="1" stop-color="${hero ? '#120c04' : st.bg1}"/></radialGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="kgold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c0"/><stop offset=".35" stop-color="#f2c94c"/><stop offset=".65" stop-color="#c8901e"/><stop offset="1" stop-color="#7a5208"/></linearGradient>
    <linearGradient id="kgoldD" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9a62e"/><stop offset="1" stop-color="#6b4506"/></linearGradient>
    <radialGradient id="aura" cx="50%" cy="50%" r="50%"><stop offset=".6" stop-color="#ffd84a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd84a" stop-opacity="0"/></radialGradient>
  </defs>
  ${hero ? '<circle cx="60" cy="60" r="60" fill="url(#aura)"/>' : ''}
  <ellipse cx="62" cy="66" rx="54" ry="54" fill="#000" opacity=".45"/>
  <circle cx="60" cy="60" r="56" fill="url(#rim)" stroke="#1a1008" stroke-width="1.5"/>
  <circle cx="60" cy="60" r="51" fill="url(#enamel)" stroke="#0008" stroke-width="1"/>
  ${studs}
  <circle cx="60" cy="60" r="46" fill="url(#rim)"/>
  <circle cx="60" cy="60" r="43.5" fill="url(#field)" stroke="#0009" stroke-width="1.2"/>
  <circle cx="60" cy="60" r="40" fill="none" stroke="${hero ? '#f5d675' : st.accent}" stroke-width=".7" stroke-dasharray="2 2.5" opacity=".7"/>
  <g transform="translate(${hero ? 17 : 20},${hero ? 18 : 20}) scale(${hero ? 0.86 : 0.8})" style="filter: drop-shadow(0 2px 1.5px rgba(0,0,0,.7))">${emblem}</g>
  <path d="M14,52 A47,47 0 0 1 106,52 A60,40 0 0 0 14,52Z" fill="url(#gloss)" opacity=".55"/>
</svg>`;
}

const cache = new Map();
export function tokenImage(type, side, hero) {
  const k = `${type}|${side}|${hero ? 1 : 0}`;
  if (!cache.has(k)) {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tokenSVG(type, side, { hero }));
    cache.set(k, img);
  }
  const img = cache.get(k);
  return img.complete && img.naturalWidth ? img : null;
}
