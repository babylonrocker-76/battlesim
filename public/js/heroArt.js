// Illustrazioni vettoriali delle carte eroe: medaglione con stemma araldico,
// corona d'alloro, spade incrociate e raggiera. Tutto SVG, nessuna immagine esterna.
import { HEROES } from '/shared/heroes.js';
import { REALMS } from '/shared/realms.js';

const SHIELD = 'M0,0 H100 V58 C100,94 72,110 50,120 C28,110 0,94 0,58 Z';

// ---------------------------------------------------------------- figure
const ball = (x, y, fill, uid) => `<circle cx="${x}" cy="${y}" r="9.5" fill="url(#ball-${fill}-${uid})" stroke="#2a1a08" stroke-width="0.8"/>`;
const fleur = (x, y, s = 1, fill = '#f0c94a') => `<g transform="translate(${x},${y}) scale(${s})" fill="${fill}">
  <path d="M0,-7 C2.5,-4 2.5,-1 0,2 C-2.5,-1 -2.5,-4 0,-7Z"/>
  <path d="M-1,1 C-6,-3 -8,1 -5,4 C-4,2 -2,2 -1,3Z"/><path d="M1,1 C6,-3 8,1 5,4 C4,2 2,2 1,3Z"/>
  <rect x="-4" y="3" width="8" height="1.6"/><path d="M-1,4.6 L1,4.6 L0,8Z"/></g>`;
const heart = (x, y, s, fill) => `<path transform="translate(${x},${y}) scale(${s}) rotate(180)" fill="${fill}" stroke="#2a1a08" stroke-width="0.6"
  d="M0,8 C-12,-1 -9,-12 -3,-11 C-1,-11 0,-9 0,-7 C0,-9 1,-11 3,-11 C9,-12 12,-1 0,8Z"/>`;
const shell = (x, y, s, fill) => {
  let ribs = '';
  for (let i = -3; i <= 3; i++) ribs += `<path d="M0,6 L${i * 2.6},${-6 + Math.abs(i) * 0.9}" stroke="#555" stroke-width="0.6"/>`;
  return `<g transform="translate(${x},${y}) scale(${s})"><path d="M-9,-3 C-9,-11 9,-11 9,-3 L2.5,6 L-2.5,6Z" fill="${fill}" stroke="#333" stroke-width="0.8"/>${ribs}
    <path d="M-4,6 L4,6 L5,9 L-5,9Z" fill="${fill}" stroke="#333" stroke-width="0.6"/></g>`;
};
const eagle = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})" fill="#141414">
  <path d="M0,-14 C3,-14 4,-11 3,-9 L6,-11 L4,-7 L2,-7 L2,6 L5,13 L0,10 L-5,13 L-2,6 L-2,-7 L-4,-7 L-6,-11 L-3,-9 C-4,-11 -3,-14 0,-14Z"/>
  <path d="M2,-5 C8,-12 15,-12 19,-8 C15,-7 17,-5 13,-4 C15,-2 13,0 10,0 C11,2 8,3 6,2 L2,2Z"/>
  <path d="M-2,-5 C-8,-12 -15,-12 -19,-8 C-15,-7 -17,-5 -13,-4 C-15,-2 -13,0 -10,0 C-11,2 -8,3 -6,2 L-2,2Z"/>
  <path d="M3,-13 L6,-12.5 L3,-11.5Z" fill="#c8a040"/></g>`;
const biscione = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M0,16 C-10,14 -10,6 0,4 C10,2 10,-6 0,-8 C-7,-9 -7,-14 -1,-15" fill="none" stroke="#1d4f9c" stroke-width="5" stroke-linecap="round"/>
  <path d="M0,16 C-10,14 -10,6 0,4 C10,2 10,-6 0,-8 C-7,-9 -7,-14 -1,-15" fill="none" stroke="#5b8fd8" stroke-width="1.4" stroke-dasharray="2 2"/>
  <path d="M-1,-15 L5,-18 L4,-14Z" fill="#1d4f9c"/>
  <g fill="#c0392b"><circle cx="7" cy="-19" r="1.8"/><path d="M5,-17.5 L9,-17 L8,-14 L6,-14Z"/></g></g>`;
const cat = (x, y, s, fill) => `<g transform="translate(${x},${y}) scale(${s})" fill="${fill}" stroke="#2a1a08" stroke-width="0.7">
  <path d="M-8,14 C-10,4 -8,-3 -3,-6 L-4,-13 L-1,-9 C0,-9.5 1,-9.5 2,-9 L5,-13 L4,-6 C7,-4 7,0 5,2 C8,6 9,10 8,14 Z"/>
  <path d="M8,13 C14,12 15,4 12,0" fill="none" stroke="${fill}" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="-1.2" cy="-6" r="0.8" fill="#2a1a08" stroke="none"/><circle cx="2.6" cy="-6" r="0.8" fill="#2a1a08" stroke="none"/></g>`;

function blazon(id, uid) {
  const clip = `<clipPath id="sh-${uid}"><path d="${SHIELD}"/></clipPath>`;
  let field = '', charges = '';
  switch (id) {
    case 'bande_nere': // Medici: d'oro a sei palle, bordura nera di lutto
      field = `<rect width="100" height="120" fill="url(#gold-${uid})"/>`;
      charges = ball(50, 24, 'blue', uid) + fleur(50, 23.5, 0.9) + ball(29, 44, 'red', uid) + ball(71, 44, 'red', uid) +
        ball(29, 68, 'red', uid) + ball(71, 68, 'red', uid) + ball(50, 90, 'red', uid) +
        `<path d="${SHIELD}" fill="none" stroke="#0d0d0d" stroke-width="14"/>`;
      break;
    case 'colleoni': { // partito d'argento e di rosso, tre figure controcambiate
      const hearts = c => heart(50, 28, 0.95, c) + heart(50, 58, 0.95, c) + heart(50, 88, 0.95, c);
      field = `<rect width="50" height="120" fill="#f1efe8"/><rect x="50" width="50" height="120" fill="#b3202a"/>`;
      charges = `<clipPath id="l-${uid}"><rect width="50" height="120"/></clipPath><clipPath id="r-${uid}"><rect x="50" width="50" height="120"/></clipPath>
        <g clip-path="url(#l-${uid})">${hearts('#b3202a')}</g><g clip-path="url(#r-${uid})">${hearts('#f1efe8')}</g>`;
      break;
    }
    case 'acuto': // d'argento allo scaglione di nero caricato di tre conchiglie
      field = `<rect width="100" height="120" fill="#f1efe8"/>`;
      charges = `<path d="M-5,82 L50,30 L105,82 L105,104 L50,52 L-5,104Z" fill="#151515"/>` +
        shell(22, 76, 0.9, '#f1efe8') + shell(50, 50, 0.9, '#f1efe8') + shell(78, 76, 0.9, '#f1efe8');
      break;
    case 'sforza': // inquartato: aquila imperiale e biscione visconteo
      field = `<rect width="50" height="60" fill="url(#gold-${uid})"/><rect x="50" width="50" height="60" fill="#f1efe8"/>
        <rect y="60" width="50" height="60" fill="#f1efe8"/><rect x="50" y="60" width="50" height="60" fill="url(#gold-${uid})"/>`;
      charges = eagle(25, 32, 1.05) + biscione(75, 32, 1.0) + biscione(25, 86, 1.0) + eagle(75, 84, 0.95) +
        `<path d="M50,0 V120 M0,60 H100" stroke="#2a1a08" stroke-width="0.8"/>`;
      break;
    case 'gattamelata': // emblema di fantasia: la "gatta melata" su campo trinciato
      field = `<rect width="100" height="120" fill="#1f4f8a"/><path d="M0,0 L100,0 L100,120Z" fill="url(#gold-${uid})"/>`;
      charges = cat(50, 62, 2.1, '#d9a441') +
        `<g fill="#e8b04a" stroke="#7a4a10" stroke-width="0.6"><path d="M18,96 C14,90 18,86 18,86 C18,86 22,90 18,96Z"/><path d="M82,30 C78,24 82,20 82,20 C82,20 86,24 82,30Z"/></g>`;
      break;
    case 'braccio': // Fortebracci (di fantasia): d'oro al montone di nero, bordura rossa
      field = `<rect width="100" height="120" fill="url(#gold-${uid})"/>`;
      charges = `<g fill="#151515" stroke="#2a1a08" stroke-width="0.8"><ellipse cx="50" cy="66" rx="24" ry="15"/>
        <path d="M28,62 C20,58 18,48 26,44 C32,42 36,48 34,54 Z"/><circle cx="24" cy="50" r="6" fill="none" stroke="#151515" stroke-width="4"/>
        <rect x="32" y="76" width="5" height="18"/><rect x="44" y="78" width="5" height="16"/><rect x="56" y="78" width="5" height="16"/><rect x="66" y="76" width="5" height="18"/></g>` +
        `<path d="${SHIELD}" fill="none" stroke="#a51d1d" stroke-width="10"/>`;
      break;
    case 'alberico': // Compagnia di San Giorgio: d'argento alla croce di rosso
      field = `<rect width="100" height="120" fill="#f1efe8"/>`;
      charges = `<rect x="40" width="20" height="120" fill="#b3202a"/><rect y="42" width="100" height="20" fill="#b3202a"/>`;
      break;
    case 'federico': // Montefeltro: bandato d'azzurro e d'oro, capo d'oro all'aquila nera
      field = `<rect width="100" height="120" fill="#1f4f8a"/>` +
        `<g transform="rotate(-35 50 60)">${[-3, -2, -1, 0, 1, 2, 3, 4].map(k => `<rect x="${k * 24}" y="-80" width="12" height="280" fill="url(#gold-${uid})"/>`).join('')}</g>`;
      charges = `<rect width="100" height="38" fill="url(#gold-${uid})"/><path d="M0,38 H100" stroke="#2a1a08" stroke-width="0.8"/>` + eagle(50, 20, 0.95);
      break;
    case 'piccinino': // di fantasia: di verde allo scaglione d'oro con tre gigli
      field = `<rect width="100" height="120" fill="#2c5a2a"/>`;
      charges = `<path d="M-5,86 L50,34 L105,86 L105,104 L50,52 L-5,104Z" fill="url(#gold-${uid})"/>` +
        fleur(24, 30, 1.5) + fleur(76, 30, 1.5) + fleur(50, 92, 1.5);
      break;
    // ---------------------------------------------------------------- principi della prima crociata
    case 'goffredo': // croce di Gerusalemme: d'argento alla croce potenziata d'oro accantonata da quattro crocette
      field = `<rect width="100" height="120" fill="#f1efe8"/>`;
      charges = `<g fill="url(#gold-${uid})" stroke="#7a5410" stroke-width="0.8"><rect x="43" y="14" width="14" height="80"/><rect x="18" y="45" width="64" height="14"/>
        <rect x="36" y="12" width="28" height="7"/><rect x="36" y="89" width="28" height="7"/><rect x="14" y="38" width="7" height="28"/><rect x="79" y="38" width="7" height="28"/>
        ${[[25, 25], [75, 25], [25, 78], [75, 78]].map(([x, y]) => `<rect x="${x - 2.5}" y="${y - 8}" width="5" height="16"/><rect x="${x - 8}" y="${y - 2.5}" width="16" height="5"/>`).join('')}</g>`;
      break;
    case 'boemondo': // Altavilla (attribuito): bandato d'azzurro e d'argento
      field = `<rect width="100" height="120" fill="#f1efe8"/>` +
        `<g transform="rotate(35 50 60)">${[-3, -2, -1, 0, 1, 2, 3, 4].map(k => `<rect x="${k * 24}" y="-80" width="12" height="280" fill="#1f4f8a"/>`).join('')}</g>`;
      break;
    case 'tancredi': // di fantasia, dagli Altavilla: scaccato di rosso e d'argento
      field = `<rect width="100" height="120" fill="#f1efe8"/>` +
        [...Array(30).keys()].filter(k => (k % 5 + Math.floor(k / 5)) % 2).map(k => `<rect x="${(k % 5) * 20}" y="${Math.floor(k / 5) * 20}" width="20" height="20" fill="#b3202a"/>`).join('');
      break;
    case 'raimondo': // Tolosa: di rosso alla croce occitana d'oro
      field = `<rect width="100" height="120" fill="#b3202a"/>`;
      charges = `<g fill="url(#gold-${uid})" stroke="#7a5410" stroke-width="0.8">
        <path d="M50,52 L36,18 L64,18Z"/><path d="M50,52 L36,86 L64,86Z"/><path d="M50,52 L16,38 L16,66Z"/><path d="M50,52 L84,38 L84,66Z"/>
        ${[[36, 16], [50, 14], [64, 16], [36, 88], [50, 90], [64, 88], [14, 38], [12, 52], [14, 66], [86, 38], [88, 52], [86, 66]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.6"/>`).join('')}</g>`;
      break;
    case 'baldovino': // Boulogne: d'oro a tre tortelli di rosso
      field = `<rect width="100" height="120" fill="url(#gold-${uid})"/>`;
      charges = ball(30, 36, 'red', uid) + ball(70, 36, 'red', uid) + ball(50, 74, 'red', uid);
      break;
    case 'roberto_normandia': // Normandia: di rosso a due leopardi d'oro
      field = `<rect width="100" height="120" fill="#b3202a"/>`;
      charges = [34, 76].map(y => `<g transform="translate(50,${y})" fill="url(#gold-${uid})" stroke="#7a5410" stroke-width="0.8">
        <path d="M-28,4 C-24,-6 -10,-8 4,-6 L14,-12 C20,-14 26,-10 26,-4 C26,2 20,4 16,2 L12,8 L8,8 L6,3 L-12,3 L-14,9 L-18,9 L-18,3 C-24,4 -30,10 -34,6 C-30,6 -28,4 -28,4Z"/>
        <circle cx="21" cy="-6" r="1.2" fill="#2a1a08"/></g>`).join('');
      break;
    case 'roberto_fiandra': // Fiandra antica: gironato d'oro e d'azzurro
      field = `<rect width="100" height="120" fill="url(#gold-${uid})"/>` +
        [0, 2, 4, 6].map(k => { const a1 = k * Math.PI / 4, a2 = (k + 1) * Math.PI / 4, R = 120;
          return `<path d="M50,58 L${50 + Math.cos(a1) * R},${58 + Math.sin(a1) * R} L${50 + Math.cos(a2) * R},${58 + Math.sin(a2) * R}Z" fill="#1f4f8a"/>`; }).join('');
      break;
    case 'ugo': // Vermandois: scaccato d'oro e d'azzurro
      field = `<rect width="100" height="120" fill="url(#gold-${uid})"/>` +
        [...Array(30).keys()].filter(k => (k % 5 + Math.floor(k / 5)) % 2).map(k => `<rect x="${(k % 5) * 20}" y="${Math.floor(k / 5) * 20}" width="20" height="20" fill="#1f4f8a"/>`).join('');
      break;
    case 'stefano': // Blois: d'azzurro alla banda d'argento cotissata d'oro
      field = `<rect width="100" height="120" fill="#1f4f8a"/>`;
      charges = `<g transform="rotate(40 50 60)"><rect x="-30" y="45" width="160" height="5" fill="url(#gold-${uid})"/><rect x="-30" y="52" width="160" height="16" fill="#f1efe8"/><rect x="-30" y="70" width="160" height="5" fill="url(#gold-${uid})"/></g>`;
      break;
    default: // capitano di guarnigione (o generale di un regno): torre d'argento merlata
      field = `<rect width="100" height="120" fill="${HEROES[id]?.general ? HEROES[id].palette.bg2 : '#8e1b1b'}"/>`;
      if (HEROES[id]?.general === 'impero') { charges = `<rect width="100" height="120" fill="url(#gold-${uid})"/>` + eagle(50, 60, 2.2); break; }
      { // potenze d'Oltremare: mezzaluna per i signori musulmani, croce per i cristiani
        const R = REALMS[HEROES[id]?.general];
        if (R?.theatre === 'crociata') {
          if (['crociata', 'bisanzio', 'armeni'].includes(HEROES[id].general)) {
            charges = `<g fill="${R.ink}" stroke="#2a1a08" stroke-width="0.8"><rect x="42" y="16" width="16" height="84"/><rect x="16" y="42" width="68" height="16"/></g>`;
          } else {
            charges = `<path d="M60,32 A30,30 0 1,0 60,92 A24,24 0 1,1 60,32Z" fill="${R.ink}" stroke="#2a1a08" stroke-width="0.8"/>
              <path d="M74,52 L77,60 L85,60 L79,65 L81,73 L74,68 L67,73 L69,65 L63,60 L71,60Z" fill="${R.ink}"/>`;
          }
          break;
        }
      }
      charges = `<g fill="#e8e4da" stroke="#2a1a08" stroke-width="1.2"><path d="M32,98 V44 H38 V36 H46 V44 H54 V36 H62 V44 H68 V98Z"/>
        <path d="M44,98 V82 C44,76 56,76 56,82 V98Z" fill="#2a1a08"/><rect x="47" y="54" width="6" height="10" fill="#2a1a08"/></g>`;
  }
  return `<defs>${clip}</defs><g clip-path="url(#sh-${uid})">${field}${charges}</g>
    <path d="${SHIELD}" fill="url(#gloss-${uid})"/>
    <path d="${SHIELD}" fill="none" stroke="url(#goldStroke-${uid})" stroke-width="4"/>`;
}

function laurel(cx, cy, r, color) {
  let out = '';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const a = Math.PI / 2 + side * (0.35 + i * 0.22);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      const rot = (a * 180 / Math.PI) + (side > 0 ? -60 : 60) + 90;
      out += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.2" ry="8" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${color}" stroke="#5a3d0a" stroke-width="0.5"/>`;
    }
  }
  return out;
}

const sword = rot => `<g transform="translate(150,118) rotate(${rot})">
  <path d="M-4,-118 L0,-132 L4,-118 L4,96 L-4,96Z" fill="url(#steel)" stroke="#333" stroke-width="0.7"/>
  <path d="M0,-124 L0,94" stroke="#fff" stroke-opacity=".55" stroke-width="1"/>
  <path d="M-26,96 C-20,92 20,92 26,96 L24,103 C18,100 -18,100 -24,103Z" fill="#c9962e" stroke="#5a3d0a"/>
  <rect x="-3.5" y="102" width="7" height="24" rx="2" fill="#4a2a14" stroke="#2a1a08"/>
  <path d="M-3.5,106 L3.5,110 M-3.5,112 L3.5,116 M-3.5,118 L3.5,122" stroke="#c9962e" stroke-width="1"/>
  <circle cy="130" r="7" fill="#d4a637" stroke="#5a3d0a"/><circle cy="130" r="2.5" fill="#8a1a1a"/></g>`;

// Illustrazione principale (viewBox 300x240)
export function heroArtSVG(id, uid = id + Math.random().toString(36).slice(2, 7)) {
  const h = HEROES[id], p = h.palette;
  let rays = '';
  for (let i = 0; i < 36; i++) {
    const a1 = (i / 36) * Math.PI * 2, a2 = a1 + Math.PI / 72;
    rays += `<path d="M150,118 L${150 + Math.cos(a1) * 260},${118 + Math.sin(a1) * 260} L${150 + Math.cos(a2) * 260},${118 + Math.sin(a2) * 260}Z"/>`;
  }
  return `<svg viewBox="0 0 300 240" xmlns="http://www.w3.org/2000/svg" class="hero-art">
  <defs>
    <radialGradient id="bg-${uid}" cx="50%" cy="48%" r="70%"><stop offset="0" stop-color="${p.bg2}"/><stop offset="1" stop-color="${p.bg1}"/></radialGradient>
    <radialGradient id="halo-${uid}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${p.glow}" stop-opacity=".55"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>
    <linearGradient id="gold-${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7e08a"/><stop offset=".5" stop-color="#d4a637"/><stop offset="1" stop-color="#a77a1c"/></linearGradient>
    <linearGradient id="goldStroke-${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset=".4" stop-color="#c9962e"/><stop offset=".7" stop-color="#f5d675"/><stop offset="1" stop-color="#8a5f12"/></linearGradient>
    <linearGradient id="gloss-${uid}" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
    <radialGradient id="ball-red-${uid}" cx="35%" cy="35%" r="65%"><stop offset="0" stop-color="#f06a5a"/><stop offset="1" stop-color="#8e1414"/></radialGradient>
    <radialGradient id="ball-blue-${uid}" cx="35%" cy="35%" r="65%"><stop offset="0" stop-color="#5d8fe0"/><stop offset="1" stop-color="#1b3d84"/></radialGradient>
    <linearGradient id="steel" x1="0" x2="1"><stop offset="0" stop-color="#7d8790"/><stop offset=".5" stop-color="#e9eef2"/><stop offset="1" stop-color="#6b747c"/></linearGradient>
    <pattern id="dam-${uid}" width="24" height="24" patternUnits="userSpaceOnUse">${fleur(12, 12, 0.7, p.accent)}</pattern>
  </defs>
  <rect width="300" height="240" fill="url(#bg-${uid})"/>
  <rect width="300" height="240" fill="url(#dam-${uid})" opacity=".07"/>
  <g fill="${p.accent}" opacity=".09">${rays}</g>
  <circle cx="150" cy="118" r="120" fill="url(#halo-${uid})"/>
  ${sword(-52)}${sword(52)}
  <circle cx="150" cy="118" r="84" fill="none" stroke="url(#goldStroke-${uid})" stroke-width="2" opacity=".7"/>
  ${laurel(150, 118, 92, '#c9a13a')}
  <circle cx="150" cy="118" r="74" fill="${p.bg1}" stroke="url(#goldStroke-${uid})" stroke-width="6"/>
  <circle cx="150" cy="118" r="66" fill="none" stroke="${p.accent}" stroke-width="0.8" stroke-dasharray="2 3" opacity=".8"/>
  <g transform="translate(112,70) scale(0.76)">${blazon(id, uid)}</g>
  <path d="M0,0 H300 V240 H0Z" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="10"/>
</svg>`;
}
