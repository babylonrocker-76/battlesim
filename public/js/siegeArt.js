// Scena animata dell'assedio e dell'assalto alle mura (SVG + animazioni CSS/SMIL).
// Castello al tramonto tra fumo e fiamme, difensori sugli spalti, olio bollente dalla porta,
// pioggia di frecce in entrambe le direzioni; le macchine d'assedio compaiono quando sono pronte
// (ariete alla porta, torre d'assedio, catapulta e trabucco che lanciano massi), le scale se non ci sono.
//
// siegeSceneSVG({ built, building, breach, hungry, assault, attacker, defender, uid, compact })

const COL = { red: ['#b02a28', '#6e1412'], blue: ['#2f5db0', '#16306a'] };
let n = 0;

function merlons(x0, x1, y, w = 9, gap = 6, fill) {
  let s = '';
  for (let x = x0; x + w <= x1; x += w + gap) s += `<rect x="${x}" y="${y - 9}" width="${w}" height="10" fill="${fill}"/>`;
  return s;
}
function bowman(x, y, flip, c) {
  const f = flip ? -1 : 1;
  return `<g transform="translate(${x} ${y}) scale(${f} 1)" class="sa-bowman"><circle cx="0" cy="-12" r="3.2" fill="#1a120c"/>
    <path d="M-3 -9 L3 -9 L4 2 L-4 2 Z" fill="${c}"/><path d="M5 -19 Q12 -11 5 -3" stroke="#2a1d12" stroke-width="1.4" fill="none"/>
    <path d="M5 -19 L5 -3" stroke="#d9c79c" stroke-width=".5"/><path d="M1 -10 L7 -11" stroke="#1a120c" stroke-width="1.6"/></g>`;
}
function soldier(x, y, c, shield = true, s = 1) {
  return `<g transform="translate(${x} ${y}) scale(${s})" class="sa-soldier"><circle cx="0" cy="-15" r="3.4" fill="#120c08"/>
    <path d="M-4 -11 L4 -11 L5 0 L-5 0 Z" fill="#120c08"/><path d="M-3 0 L-4 7 M3 0 L4 7" stroke="#120c08" stroke-width="2.2"/>
    <path d="M3 -10 L9 -24" stroke="#3a2a1a" stroke-width="1.3"/><path d="M8.5 -25 L10 -29 L9.6 -24 Z" fill="#cfc3a8"/>
    ${shield ? `<path d="M-9 -12 L-2 -12 L-2 -3 Q-5.5 2 -9 -3 Z" fill="${c}" stroke="#0a0604" stroke-width=".8"/>` : ''}</g>`;
}
function flame(x, y, s, id, delay = 0) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><g class="sa-flame" style="animation-delay:${delay}s">
    <path d="M0 0 C-9 -6 -7 -16 -2 -24 C-1 -17 3 -16 2 -26 C9 -18 11 -6 0 0 Z" fill="url(#${id}-fire)"/>
    <path d="M0 0 C-4 -3 -4 -9 -1 -13 C0 -9 2 -9 2 -14 C5 -9 5 -3 0 0 Z" fill="#fff3b0" opacity=".85"/></g></g>`;
}
function smoke(x, y, r, delay) {
  return `<circle class="sa-smoke" cx="${x}" cy="${y}" r="${r}" style="animation-delay:${delay}s"/>`;
}
// una freccia che vola da (x0,y0) a (x1,y1)
function arrow(x0, y0, x1, y1, dur, delay, cls, fire = false) {
  const a = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI;
  return `<g class="${cls}" style="--dx:${x1 - x0}px;--dy:${y1 - y0}px;animation-duration:${dur}s;animation-delay:${delay}s">
    <g transform="translate(${x0} ${y0}) rotate(${a})">${fire ? '<path d="M-30 0 L-2 0" stroke="#ff8a1c" stroke-width="3" stroke-linecap="round" opacity=".55" class="sa-trail"/><circle cx="-1" cy="0" r="3" fill="#ffd060"/>' : ''}<path d="M-14 0 L0 0" stroke="#2a1d12" stroke-width="1.3"/><path d="M0 0 L-4 -2 L-4 2 Z" fill="#d6d0c0"/>
    <path d="M-14 0 L-17 -2.4 M-14 0 L-17 2.4" stroke="#e8dcc0" stroke-width=".9"/></g></g>`;
}

export function siegeSceneSVG(o = {}) {
  const id = `sa${o.uid ?? ++n}`;
  const built = o.built ?? [];
  const att = COL[o.attacker ?? 'red'], def = COL[o.defender ?? 'blue'];
  const has = e => built.includes(e);
  const ladders = !has('torre') && !has('ariete');
  const W = 960, H = 240, G = 206; // G = linea del terreno
  // --- cielo, colline, fumo lontano
  let s = `<svg class="siege-art" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Assedio del castello">
  <defs>
    <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#140906"/><stop offset=".45" stop-color="#4a160b"/><stop offset=".8" stop-color="#b8441a"/><stop offset="1" stop-color="#f08a2c"/></linearGradient>
    <linearGradient id="${id}-stone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d5a48"/><stop offset=".6" stop-color="#4a3c30"/><stop offset="1" stop-color="#2a211a"/></linearGradient>
    <linearGradient id="${id}-stone2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a2e24"/><stop offset=".5" stop-color="#5e4c3c"/><stop offset="1" stop-color="#33281f"/></linearGradient>
    <linearGradient id="${id}-fire" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffdf6a"/><stop offset=".45" stop-color="#ff8a1c"/><stop offset="1" stop-color="#c2240c" stop-opacity=".2"/></linearGradient>
    <linearGradient id="${id}-oil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset=".5" stop-color="#ff9a24"/><stop offset="1" stop-color="#d1400e"/></linearGradient>
    <radialGradient id="${id}-glow"><stop offset="0" stop-color="#ffb347" stop-opacity=".75"/><stop offset="1" stop-color="#ff6a00" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe3a0"/><stop offset=".4" stop-color="#ff9a3c" stop-opacity=".7"/><stop offset="1" stop-color="#ff6a1c" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a5230"/><stop offset="1" stop-color="#3e2814"/></linearGradient>
    <filter id="${id}-blur"><feGaussianBlur stdDeviation="4"/></filter>
    <pattern id="${id}-brick" width="22" height="12" patternUnits="userSpaceOnUse"><path d="M0 0 H22 M0 6 H22 M11 0 V6 M0 6 V12 M22 6 V12" stroke="#00000035" stroke-width=".8" fill="none"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#${id}-sky)"/>
  <circle cx="770" cy="150" r="95" fill="url(#${id}-sun)"/>
  <path d="M0 170 Q80 140 170 158 T340 150 T520 146 T720 152 T960 140 V${H} H0 Z" fill="#2a120a" opacity=".85"/>
  <path d="M0 186 Q120 168 240 180 T520 174 T780 182 T960 170 V${H} H0 Z" fill="#1c0d07"/>
  <g class="sa-smokes" filter="url(#${id}-blur)">${smoke(220, 150, 18, 0)}${smoke(250, 140, 14, 1.6)}${smoke(700, 120, 20, .8)}${smoke(730, 110, 16, 2.4)}${smoke(480, 60, 16, 1.2)}${smoke(860, 160, 14, 3)}</g>`;

  // --- castello: mastio, torri, cortina, porta
  const stone = `url(#${id}-stone)`;
  s += `<g class="sa-castle">
    <rect x="430" y="34" width="100" height="120" fill="url(#${id}-stone2)"/><rect x="430" y="34" width="100" height="120" fill="url(#${id}-brick)"/>
    ${merlons(430, 530, 34, 10, 8, '#4f4032')}
    <path class="sa-banner" d="M481 4 L481 24 Q496 18 511 26 L511 6 Q496 -2 481 4 Z" fill="${def[0]}" stroke="${def[1]}" stroke-width="1"/>
    <path d="M480 34 L480 2" stroke="#2a1d12" stroke-width="2.2"/>
    <rect x="466" y="70" width="8" height="16" rx="4" fill="#ffb347" class="sa-window"/><rect x="490" y="70" width="8" height="16" rx="4" fill="#ffb347" class="sa-window" style="animation-delay:.7s"/>
    <rect x="300" y="100" width="360" height="${G - 100}" fill="${stone}"/><rect x="300" y="100" width="360" height="${G - 100}" fill="url(#${id}-brick)"/>
    ${merlons(300, 660, 100, 11, 7, '#57473a')}
    <rect x="262" y="60" width="58" height="${G - 60}" fill="${stone}"/><rect x="262" y="60" width="58" height="${G - 60}" fill="url(#${id}-brick)"/>${merlons(262, 322, 60, 10, 6, '#5a4a3c')}
    <rect x="640" y="60" width="58" height="${G - 60}" fill="${stone}"/><rect x="640" y="60" width="58" height="${G - 60}" fill="url(#${id}-brick)"/>${merlons(640, 700, 60, 10, 6, '#5a4a3c')}
    <rect x="286" y="96" width="6" height="14" rx="3" fill="#120a06"/><rect x="664" y="96" width="6" height="14" rx="3" fill="#120a06"/>
    <path d="M450 ${G} V160 A30 30 0 0 1 510 160 V${G} Z" fill="#140c08"/>
    <g class="${has('ariete') ? 'sa-gate-broken' : ''}"><path d="M454 ${G} V162 A26 26 0 0 1 506 162 V${G}" fill="none" stroke="#3a2a1a" stroke-width="3"/>
    ${[460, 470, 480, 490, 500].map(x => `<path d="M${x} ${has('ariete') ? 176 : 150} V${G}" stroke="#5a4028" stroke-width="2.4"/>`).join('')}
    ${[168, 182, 196].map(y => `<path d="M454 ${y} H506" stroke="#5a4028" stroke-width="2"/>`).join('')}</g>
  </g>`;
  if (o.breach) s += `<path d="M580 100 L596 128 L586 150 L604 176 L596 ${G} L640 ${G} L640 100 Z" fill="#1a0f0a"/><path d="M580 100 L596 128 L586 150 L604 176 L596 ${G}" stroke="#8a6a4a" stroke-width="2" fill="none"/>
    <g fill="#5e4c3c">${[[600, 200], [612, 196], [624, 202], [590, 203]].map(([x, y]) => `<rect x="${x}" y="${y}" width="9" height="6" transform="rotate(${x % 30} ${x} ${y})"/>`).join('')}</g>`;

  // --- difensori sugli spalti (meno numerosi se affamati)
  const bows = [276, 296, 336, 372, 408, 552, 588, 624, 656, 680].filter((_, i) => !o.hungry || i % 3);
  s += `<g>${bows.map((x, i) => bowman(x, x < 320 || x > 640 ? 58 : 99, x > 480, def[0])).join('')}</g>`;
  // braceri e fiamme sulle torri
  s += `${flame(270, 50, .8, id, .2)}${flame(692, 50, .8, id, .6)}<circle cx="270" cy="40" r="22" fill="url(#${id}-glow)"/><circle cx="692" cy="40" r="22" fill="url(#${id}-glow)"/>`;
  // --- olio bollente dalla caditoia sopra la porta
  s += `<g class="sa-oil"><path d="M458 92 L482 92 L478 104 L462 104 Z" fill="#2a1d12"/><path d="M470 86 Q480 70 474 60" stroke="#cfc3a8" stroke-width="2" fill="none" class="sa-steam"/>
    <g transform="rotate(-28 470 98)"><path d="M462 88 Q470 80 480 88 L478 100 Q470 104 462 100 Z" fill="#1a120c" stroke="#5a4028"/></g>
    <path class="sa-pour" d="M480 100 C486 116 482 140 486 ${G - 6}" stroke="url(#${id}-oil)" stroke-width="5" fill="none" stroke-linecap="round"/>
    <ellipse cx="488" cy="${G - 2}" rx="20" ry="4" fill="#ff9a24" opacity=".8"/>
    ${flame(478, G - 2, .7, id, 0)}${flame(498, G - 1, .55, id, .4)}<g filter="url(#${id}-blur)">${smoke(488, G - 30, 10, .5)}</g></g>`;

  // --- macchine d'assedio
  if (has('torre')) s += `<g class="sa-tower">
    <path d="M222 ${G} L232 84 L290 84 L298 ${G} Z" fill="url(#${id}-wood)" stroke="#2a1a0c" stroke-width="2"/>
    ${[110, 140, 170].map(y => `<path d="M228 ${y} H294" stroke="#2a1a0c" stroke-width="2"/>`).join('')}
    <path d="M232 84 L290 84 L286 72 L236 72 Z" fill="#5a3a1c"/><path d="M290 96 L318 100 L318 106 L290 104 Z" fill="#6a4624" class="sa-bridge"/>
    <circle cx="232" cy="${G - 2}" r="7" fill="#2a1a0c"/><circle cx="288" cy="${G - 2}" r="7" fill="#2a1a0c"/>
    ${soldier(252, 82, att[0], true, .9)}${soldier(270, 82, att[0], true, .9)}
    <path d="M232 120 h56 v8 h-56 z" fill="#8a2a1a" opacity=".55"/></g>`;
  if (has('ariete')) s += `<g class="sa-ram">
    <path d="M376 ${G - 6} L390 160 L452 160 L460 ${G - 6} Z" fill="url(#${id}-wood)" stroke="#2a1a0c" stroke-width="2"/>
    <path d="M384 172 L456 172" stroke="#2a1a0c" stroke-width="1.5"/>
    <g class="sa-ram-log"><rect x="372" y="182" width="88" height="10" rx="5" fill="#6a4624" stroke="#2a1a0c"/><path d="M460 181 L470 187 L460 193 Z" fill="#8f8a80"/></g>
    <circle cx="392" cy="${G - 2}" r="6" fill="#2a1a0c"/><circle cx="446" cy="${G - 2}" r="6" fill="#2a1a0c"/></g>`;
  if (ladders) s += `<g class="sa-ladders">
    ${[[350, 100], [600, 100]].map(([x, y]) => `<g><path d="M${x - 26} ${G} L${x} ${y - 6} M${x - 14} ${G} L${x + 10} ${y - 4}" stroke="#7a5230" stroke-width="2.6"/>
      ${[0.2, 0.4, 0.6, 0.8].map(t => `<path d="M${x - 26 + 26 * t} ${G - (G - y + 6) * t} L${x - 14 + 24 * t} ${G - (G - y + 4) * t}" stroke="#7a5230" stroke-width="2"/>`).join('')}
      <g class="sa-climb">${soldier(x - 18, G - 40, att[0], true, .8)}</g></g>`).join('')}</g>`;
  if (has('catapulta')) s += `<g class="sa-catapult">
    <path d="M70 ${G} L84 182 L134 182 L144 ${G} Z" fill="url(#${id}-wood)" stroke="#2a1a0c" stroke-width="2"/>
    <circle cx="86" cy="${G - 2}" r="6" fill="#2a1a0c"/><circle cx="132" cy="${G - 2}" r="6" fill="#2a1a0c"/>
    <g class="sa-cat-arm"><path d="M108 184 L76 146" stroke="#5a3a1c" stroke-width="5" stroke-linecap="round"/><circle cx="74" cy="143" r="6" fill="#3a2a1a"/></g>
    <circle r="7" fill="#6b5a4a" stroke="#2a1d12"><animateMotion dur="2.6s" repeatCount="indefinite" path="M76 140 Q260 -10 420 120" keyPoints="0;1;1" keyTimes="0;.55;1" calcMode="linear"/><animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.55;.56;1" dur="2.6s" repeatCount="indefinite"/></circle>
    <g class="sa-impact" style="--d:2.6s">${flame(420, 122, .9, id, 0)}</g></g>`;
  if (has('trabucco')) s += `<g class="sa-trebuchet">
    <path d="M820 ${G} L850 120 L880 ${G}" stroke="#4a3018" stroke-width="5" fill="none"/><path d="M806 ${G} H894" stroke="#4a3018" stroke-width="6"/>
    <g class="sa-treb-arm"><path d="M850 120 L780 70" stroke="#6a4624" stroke-width="5" stroke-linecap="round"/><path d="M850 120 L872 136" stroke="#6a4624" stroke-width="5"/>
      <rect x="864" y="134" width="20" height="18" fill="#3a2a1a"/><path d="M780 70 L770 96" stroke="#cfc3a8" stroke-width="1"/></g>
    <circle r="10" fill="#5e4c3c" stroke="#2a1d12"><animateMotion dur="3.4s" repeatCount="indefinite" path="M770 70 Q700 -30 610 118" keyPoints="0;1;1" keyTimes="0;.5;1" calcMode="linear"/><animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.5;.51;1" dur="3.4s" repeatCount="indefinite"/></circle>
    <g class="sa-impact" style="--d:3.4s;--o:.5">${flame(610, 120, 1.1, id, 0)}</g></g>`;
  if (o.building) s += `<g class="sa-work"><rect x="140" y="${G - 22}" width="46" height="22" fill="url(#${id}-wood)" opacity=".9"/><path d="M136 ${G - 22} L163 ${G - 44} L190 ${G - 22}" stroke="#6a4624" stroke-width="3" fill="none"/>
    <g class="sa-hammer"><path d="M196 ${G - 18} L208 ${G - 30}" stroke="#2a1a0c" stroke-width="2.4"/><rect x="205" y="${G - 36}" width="8" height="5" fill="#8f8a80" transform="rotate(-45 209 ${G - 33})"/></g>
    ${soldier(194, G, '#5a4028', false, .8)}</g>`;

  // --- assedianti in primo piano, stendardo
  const foes = o.assault ? [90, 150, 205, 330, 380, 560, 610, 720, 770, 900] : [120, 180, 760, 830, 900];
  s += `<g>${foes.map((x, i) => soldier(x, G + 10 + (i % 2) * 6, att[0], i % 3 !== 2, 1)).join('')}</g>
    <path d="M40 ${G + 18} V${G - 50}" stroke="#2a1d12" stroke-width="2.4"/><path class="sa-banner" d="M41 ${G - 50} L41 ${G - 26} Q60 ${G - 20} 78 ${G - 24} L78 ${G - 48} Q60 ${G - 56} 41 ${G - 50} Z" fill="${att[0]}" stroke="${att[1]}"/>
    <path d="M920 ${G + 18} V${G - 46}" stroke="#2a1d12" stroke-width="2.4"/><path class="sa-banner" d="M921 ${G - 46} L921 ${G - 24} Q938 ${G - 18} 954 ${G - 22} L954 ${G - 44} Q938 ${G - 52} 921 ${G - 46} Z" fill="${att[0]}" stroke="${att[1]}" style="animation-delay:.5s"/>`;
  // fuochi sul campo
  s += `${flame(170, G + 12, 1, id, .3)}${flame(820, G + 14, .9, id, .9)}<circle cx="170" cy="${G}" r="30" fill="url(#${id}-glow)"/><circle cx="820" cy="${G}" r="28" fill="url(#${id}-glow)"/>`;

  // --- pioggia di frecce: dagli spalti verso il campo e dal campo verso gli spalti
  let rain = '';
  const k = o.assault ? 16 : 8;
  for (let i = 0; i < k; i++) {
    const x0 = 290 + (i * 47) % 380, x1 = 60 + (i * 83) % 840;
    rain += arrow(x0, 92, x1, G + 6, 1.4 + (i % 4) * .2, (i * .27) % 2.2, 'sa-arrow down', i % 4 === 1);
  }
  for (let i = 0; i < (o.assault ? 10 : 4); i++) {
    const x0 = 100 + (i * 97) % 760, x1 = 300 + (i * 41) % 360;
    rain += arrow(x0, G - 6, x1, 96 + (i % 3) * 4, 1.3 + (i % 3) * .2, (i * .37) % 2, 'sa-arrow up', i % 3 === 0);
  }
  s += `<g class="sa-rain">${rain}</g>`;
  // braci che salgono dagli incendi
  let embers = '';
  for (let i = 0; i < 22; i++) {
    const x = [170, 488, 820, 270, 692, 420, 610][i % 7] + ((i * 13) % 30) - 15, y = [G, G, G, 46, 46, 120, 120][i % 7];
    embers += `<circle class="sa-ember" cx="${x}" cy="${y}" r="${1 + (i % 3) * .6}" style="--ex:${((i * 29) % 50) - 25}px;animation-duration:${2.2 + (i % 5) * .4}s;animation-delay:${(i * .31) % 3}s"/>`;
  }
  s += `<g>${embers}</g>`;
  s += `<rect width="${W}" height="${H}" fill="url(#${id}-glow)" opacity=".06"/></svg>`;
  return s;
}
