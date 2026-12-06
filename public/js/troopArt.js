// Emblemi vettoriali delle truppe e illustrazione della carta (stesso stile delle carte eroe).
import { TROOP_TYPES } from '/shared/troops.js';

// Aspetto di ogni carta: palette, rango (cornice) e categoria.
export const TROOP_STYLE = {
  milizia:            { bg1: '#22170d', bg2: '#5a3d22', accent: '#d6a35e', glow: '#ffb46a', tier: 'bronze', rank: 'Comune',     kind: 'Fanteria' },
  fanteria_leggera:   { bg1: '#1a2012', bg2: '#4a5530', accent: '#d9c98a', glow: '#d8f08a', tier: 'bronze', rank: 'Comune',     kind: 'Fanteria' },
  picchiere:          { bg1: '#141c26', bg2: '#3a5168', accent: '#c9d6e3', glow: '#9cc8ff', tier: 'silver', rank: 'Non comune', kind: 'Fanteria pesante' },
  spadaccino:         { bg1: '#2a0d10', bg2: '#6e2129', accent: '#f0c9a0', glow: '#ff8a7a', tier: 'gold',   rank: 'Raro',       kind: 'Fanteria pesante' },
  arciere:            { bg1: '#0f2416', bg2: '#2c5a39', accent: '#cfe6b0', glow: '#a8f0c0', tier: 'silver', rank: 'Non comune', kind: 'Tiratori' },
  cavalleria_leggera: { bg1: '#2a1d08', bg2: '#7a5a1e', accent: '#f2d58a', glow: '#ffd27a', tier: 'gold',   rank: 'Raro',       kind: 'Cavalleria' },
  cavalleria_pesante: { bg1: '#1a0f2c', bg2: '#4b2a74', accent: '#e8d3ff', glow: '#c9a0ff', tier: 'gold',   rank: 'Epico',      kind: 'Cavalleria pesante' },
  arciere_a_cavallo:  { bg1: '#222', bg2: '#555', accent: '#ddd', glow: '#fff', tier: 'silver', rank: '—', kind: 'Cavalleria' },
};

export const METAL = {
  bronze: { m1: '#f3c59a', m2: '#b0703a', m3: '#6e3f17', leaf: '#b07a45' },
  silver: { m1: '#ffffff', m2: '#a9b4bf', m3: '#5b6670', leaf: '#aab4bd' },
  gold:   { m1: '#fff2b0', m2: '#c9962e', m3: '#8a5f12', leaf: '#c9a13a' },
};

// ------------------------------------------------------------------ emblemi (box 100x100)
const wood = '#7a4a22', woodD = '#4a2a10', steelS = 'url(#tsteel)';
export const EMBLEMS = {
  milizia: () => `
    <g transform="rotate(-35 50 50)">
      <rect x="47.5" y="18" width="5" height="78" rx="2" fill="${wood}" stroke="${woodD}"/>
      <path d="M38,22 V6 M50,20 V2 M62,22 V6" stroke="${steelS}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M38,22 Q50,30 62,22" fill="none" stroke="${steelS}" stroke-width="4"/>
    </g>
    <g transform="rotate(35 50 50)">
      <rect x="47.5" y="14" width="5" height="82" rx="2" fill="${wood}" stroke="${woodD}"/>
      <path d="M50,16 C34,6 16,10 6,22 C20,16 34,16 50,24Z" fill="${steelS}" stroke="#333" stroke-width="0.8"/>
      <rect x="44" y="60" width="12" height="3" rx="1.5" fill="${woodD}"/>
    </g>`,
  fanteria_leggera: () => `
    <g transform="rotate(30 50 50)">
      <rect x="47.5" y="8" width="5" height="88" rx="2" fill="${wood}" stroke="${woodD}"/>
      <path d="M52,12 C66,6 76,14 74,30 C66,26 60,26 52,28Z" fill="${steelS}" stroke="#333" stroke-width="0.8"/>
    </g>
    <circle cx="44" cy="56" r="30" fill="#8a5a2a" stroke="#3a220c" stroke-width="2.5"/>
    <circle cx="44" cy="56" r="30" fill="url(#tplank)" opacity=".5"/>
    <circle cx="44" cy="56" r="26" fill="none" stroke="#c9a35a" stroke-width="1.5"/>
    <path d="M44,26 V86 M14,56 H74" stroke="#5a3a1a" stroke-width="1.2" opacity=".6"/>
    <circle cx="44" cy="56" r="8" fill="${steelS}" stroke="#333"/><circle cx="41.5" cy="53.5" r="2.5" fill="#fff" opacity=".6"/>`,
  picchiere: () => {
    const pike = (rot, flag = false) => `<g transform="rotate(${rot} 50 96)">
      <rect x="47.8" y="14" width="4.4" height="84" fill="${wood}" stroke="${woodD}" stroke-width="0.6"/>
      <path d="M50,-4 C57,4 57,12 50,18 C43,12 43,4 50,-4Z" fill="${steelS}" stroke="#333" stroke-width="0.7"/>
      ${flag ? '<path d="M51.4,18 L72,24 L51.4,32Z" fill="#b3202a" stroke="#5a0d0d" stroke-width="0.6"/><path d="M51.4,22 L64,24.5 L51.4,28Z" fill="#f0d27a"/>' : ''}</g>`;
    return pike(-26) + pike(26) + pike(0, true) + '<rect x="36" y="70" width="28" height="5" rx="2" fill="#b3202a" stroke="#5a0d0d"/>';
  },
  spadaccino: () => `
    <g><path d="M50,2 L54,10 L54,74 L46,74 L46,10Z" fill="${steelS}" stroke="#333" stroke-width="0.7"/>
      <path d="M50,6 V72" stroke="#fff" stroke-opacity=".5"/>
      <rect x="30" y="74" width="40" height="5" rx="2.5" fill="#c9962e" stroke="#5a3d0a"/>
      <rect x="47" y="79" width="6" height="12" fill="#4a2a14"/><circle cx="50" cy="94" r="4.5" fill="#c9962e" stroke="#5a3d0a"/></g>
    <path d="M26,30 H74 V52 C74,70 62,80 50,86 C38,80 26,70 26,52Z" fill="#9a1c26" stroke="#e8c766" stroke-width="2.5"/>
    <path d="M47,34 H53 V54 H68 V60 H53 V80 L50,82 L47,80 V60 H32 V54 H47Z" fill="#f1efe8"/>
    <path d="M26,30 H74 V52 C74,70 62,80 50,86 C38,80 26,70 26,52Z" fill="url(#tgloss)"/>`,
  arciere: () => `
    <path d="M30,6 C70,22 70,78 30,94" fill="none" stroke="#6b3e17" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M30,6 C70,22 70,78 30,94" fill="none" stroke="#c08a4a" stroke-width="1.6" stroke-linecap="round"/>
    <rect x="52" y="44" width="8" height="12" rx="2" fill="#3a220c"/>
    <path d="M30,6 L18,50 L30,94" fill="none" stroke="#efe2c2" stroke-width="1.2"/>
    <path d="M18,50 L92,50" stroke="#8a5a2a" stroke-width="2.4"/>
    <path d="M92,50 L82,45 L84,50 L82,55Z" fill="${steelS}" stroke="#333" stroke-width="0.6"/>
    <path d="M18,50 L26,45 M18,50 L26,55 M22,50 L30,45 M22,50 L30,55" stroke="#e8e2d0" stroke-width="2"/>`,
  cavalleria_leggera: () => `
    <path d="M24,96 C22,78 26,62 34,50 C38,42 40,34 38,22 L46,30 C48,24 52,20 56,20 L56,12 L64,24
      C74,30 84,42 90,52 C94,58 92,66 86,66 C80,66 76,62 70,62 C66,66 66,72 68,80 C70,88 70,92 70,96Z"
      fill="url(#thorse)" stroke="#2a1a08" stroke-width="1.5"/>
    <path d="M38,24 C34,34 30,44 26,54 C24,62 22,74 22,84" fill="none" stroke="#2a1a08" stroke-width="5" stroke-linecap="round"/>
    <path d="M40,26 C36,36 32,46 30,56" fill="none" stroke="#5a3a1a" stroke-width="2"/>
    <circle cx="66" cy="38" r="2.6" fill="#140a02"/><circle cx="66.8" cy="37.2" r="0.8" fill="#fff"/>
    <path d="M86,60 C84,58 84,56 86,55" stroke="#140a02" stroke-width="1.2" fill="none"/>
    <path d="M56,36 L82,58 M58,44 L72,58 L84,60" stroke="#b3202a" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    <circle cx="72" cy="58" r="2" fill="#c9962e"/>`,
  cavalleria_pesante: () => `
    <g transform="rotate(28 50 50)"><path d="M50,-6 L54,8 L53,96 L47,96 L46,8Z" fill="${wood}" stroke="${woodD}"/>
      <path d="M50,-8 L53,4 L47,4Z" fill="${steelS}"/><path d="M53,12 L74,18 L53,26Z" fill="#4b2a74" stroke="#e8d3ff" stroke-width="0.6"/></g>
    <path d="M40,14 C30,4 34,-2 44,4 C46,0 54,0 56,4 C66,-2 70,4 60,14" fill="#7a2fb0" stroke="#2a0f40" stroke-width="1"/>
    <path d="M28,34 Q28,14 50,14 Q72,14 72,34 L72,80 Q50,90 28,80Z" fill="${steelS}" stroke="#222" stroke-width="2"/>
    <rect x="28" y="44" width="44" height="6" fill="#111"/><rect x="47.5" y="40" width="5" height="44" fill="#c9962e" stroke="#5a3d0a" stroke-width="0.6"/>
    <rect x="28" y="40" width="44" height="3" fill="#c9962e" stroke="#5a3d0a" stroke-width="0.6"/>
    ${[0, 1, 2].map(i => `<circle cx="${58 + (i % 2) * 5}" cy="${58 + i * 6}" r="1.4" fill="#111"/><circle cx="${42 - (i % 2) * 5}" cy="${58 + i * 6}" r="1.4" fill="#111"/>`).join('')}
    <path d="M30,30 Q34,18 50,17" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>`,
  arciere_a_cavallo: () => `<text x="50" y="66" text-anchor="middle" font-size="54" fill="#ddd">?</text>`,
};

export const DEFS = `<linearGradient id="tsteel" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#f2f5f7"/><stop offset=".45" stop-color="#aab4bc"/><stop offset=".55" stop-color="#e3e8ec"/><stop offset="1" stop-color="#5f6870"/></linearGradient>
  <linearGradient id="tgloss" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
  <linearGradient id="thorse" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#c58a4e"/><stop offset=".6" stop-color="#8a5226"/><stop offset="1" stop-color="#4a2a10"/></linearGradient>
  <pattern id="tplank" width="8" height="100" patternUnits="userSpaceOnUse"><rect width="8" height="100" fill="#a8743c"/><rect width="1" height="100" fill="#3a220c"/></pattern>`;

// Piccola icona (per bonus/malus e barra in alto)
export function troopIconSVG(type, size = 22) {
  const st = TROOP_STYLE[type] ?? TROOP_STYLE.arciere_a_cavallo;
  return `<svg viewBox="-6 -6 112 112" width="${size}" height="${size}" class="troop-icon" aria-hidden="true">
    <defs>${DEFS}</defs><circle cx="50" cy="50" r="55" fill="${st.bg2}" stroke="${st.accent}" stroke-width="5"/>
    <g transform="translate(14,14) scale(.72)">${(EMBLEMS[type] ?? EMBLEMS.arciere_a_cavallo)()}</g></svg>`;
}

function laurel(cx, cy, r, color) {
  let out = '';
  for (const side of [-1, 1]) for (let i = 0; i < 11; i++) {
    const a = Math.PI / 2 + side * (0.35 + i * 0.22), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    const rot = (a * 180 / Math.PI) + (side > 0 ? -60 : 60) + 90;
    out += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.2" ry="8" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${color}" stroke="#3a2608" stroke-width="0.5"/>`;
  }
  return out;
}

// Illustrazione della carta (viewBox 300x240)
export function troopArtSVG(type, uid = type + Math.random().toString(36).slice(2, 7)) {
  const st = TROOP_STYLE[type], m = METAL[st.tier];
  let rays = '';
  for (let i = 0; i < 36; i++) {
    const a1 = (i / 36) * Math.PI * 2, a2 = a1 + Math.PI / 72;
    rays += `<path d="M150,118 L${150 + Math.cos(a1) * 260},${118 + Math.sin(a1) * 260} L${150 + Math.cos(a2) * 260},${118 + Math.sin(a2) * 260}Z"/>`;
  }
  return `<svg viewBox="0 0 300 240" xmlns="http://www.w3.org/2000/svg" class="troop-art">
  <defs>${DEFS}
    <radialGradient id="bg-${uid}" cx="50%" cy="48%" r="70%"><stop offset="0" stop-color="${st.bg2}"/><stop offset="1" stop-color="${st.bg1}"/></radialGradient>
    <radialGradient id="halo-${uid}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${st.glow}" stop-opacity=".5"/><stop offset="1" stop-color="${st.glow}" stop-opacity="0"/></radialGradient>
    <radialGradient id="med-${uid}" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="${st.bg2}"/><stop offset="1" stop-color="${st.bg1}"/></radialGradient>
    <linearGradient id="ring-${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.m1}"/><stop offset=".45" stop-color="${m.m2}"/><stop offset=".7" stop-color="${m.m1}"/><stop offset="1" stop-color="${m.m3}"/></linearGradient>
  </defs>
  <rect width="300" height="240" fill="url(#bg-${uid})"/>
  <g fill="${st.accent}" opacity=".08">${rays}</g>
  <circle cx="150" cy="118" r="120" fill="url(#halo-${uid})"/>
  ${laurel(150, 118, 92, m.leaf)}
  <circle cx="150" cy="118" r="74" fill="url(#med-${uid})" stroke="url(#ring-${uid})" stroke-width="6"/>
  <circle cx="150" cy="118" r="66" fill="none" stroke="${st.accent}" stroke-width="0.8" stroke-dasharray="2 3" opacity=".8"/>
  <g transform="translate(94,62) scale(1.12)" filter="drop-shadow(0 3px 3px rgba(0,0,0,.6))">${EMBLEMS[type]()}</g>
  <path d="M0,0 H300 V240 H0Z" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="10"/>
</svg>`;
}

export const TROOP_IDS = Object.keys(TROOP_TYPES);
