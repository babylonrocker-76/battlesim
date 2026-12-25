// Pannello di fine partita: vittoria per chi vince, sconfitta per chi perde.
import { HEROES } from '/shared/heroes.js';
import { SCENARIOS } from '/shared/scenarios.js';
import { unitInfo } from '/shared/troops.js';
import { heroArtSVG } from './heroArt.js';

const SIDE = { red: 'Rosso', blue: 'Blu' };
const other = s => (s === 'red' ? 'blue' : 'red');
const alive = u => u.men.filter(h => h > 0).length;

const filigree = `<svg viewBox="0 0 40 40" class="br-corner"><path d="M2,38 V14 C2,7 7,2 14,2 H38" fill="none" stroke="currentColor" stroke-width="2.5"/>
  <path d="M8,38 V18 C8,12 12,8 18,8 H38" fill="none" stroke="currentColor" stroke-width="1"/>
  <circle cx="14" cy="14" r="3.2" fill="currentColor"/><path d="M14,4 C18,10 10,10 14,14 C10,10 10,18 4,14" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
const corners = ['tl', 'tr', 'bl', 'br'].map(c => filigree.replace('br-corner', `br-corner ${c}`)).join('');

// corona d'alloro attorno al ritratto
function laurel(defeat) {
  const leaves = [];
  // due rami che salgono dai lati, dal nastro in basso fin quasi in cima
  for (let i = 0; i < 12; i++) {
    const deg = -105 + i * 15; // da sotto a sopra
    for (const sgn of [1, -1]) {
      const th = deg * Math.PI / 180;
      const x = 100 + sgn * Math.cos(th) * 88, y = 100 - Math.sin(th) * 88;
      const tang = Math.atan2(-Math.cos(th), sgn * -Math.sin(th)) * 180 / Math.PI;
      const off = i % 2 ? 1 : -1;
      const lx = x + sgn * Math.cos(th) * 7 * off, ly = y - Math.sin(th) * 7 * off;
      leaves.push(`<ellipse cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" rx="12" ry="4.8" transform="rotate(${(tang + off * sgn * 28).toFixed(0)} ${lx.toFixed(1)} ${ly.toFixed(1)})"/>`);
    }
  }
  const c = defeat ? ['#8a8272', '#4a4238'] : ['#fff2b0', '#b07d1c'];
  return `<svg viewBox="0 0 200 200" class="vp-laurel" aria-hidden="true"><defs><linearGradient id="vpLeaf" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs>
    <g fill="url(#vpLeaf)" stroke="#2a1a08" stroke-width=".8">${leaves.join('')}</g>
    <path d="M86 186 Q100 176 114 186 L108 196 L100 190 L92 196 Z" fill="${defeat ? '#5a4c3c' : '#8a1a1a'}" stroke="#2a1a08"/></svg>`;
}

function ledger(s, side) {
  const us = s.units.filter(u => u.side === side), foes = s.units.filter(u => u.side !== side);
  const men = us.reduce((a, u) => a + u.men.length, 0), up = us.reduce((a, u) => a + alive(u), 0);
  const wounded = us.reduce((a, u) => a + u.men.filter(h => h > 0 && h < unitInfo(u).hp).length, 0);
  const kills = foes.reduce((a, u) => a + u.men.filter(h => h <= 0).length, 0);
  const plat = us.filter(u => alive(u) > 0).length;
  const hero = HEROES[s.heroes?.[side]];
  const row = (k, v, cls = '') => `<div class="vp-row ${cls}"><span>${k}</span><b>${v}</b></div>`;
  return `<div class="vp-ledger ${side} ${s.winner === side ? 'win' : 'lose'}">
    <div class="vp-ledger-head"><span>${SIDE[side]}</span><small>${s.players[side]?.name ?? ''}${hero ? ` · ${hero.name}` : ''}</small></div>
    <div class="vp-bar"><i style="width:${(100 * up) / men}%"></i></div>
    ${row('Uomini in piedi', `${up} / ${men}`)}
    ${row('Caduti', men - up, 'dead')}
    ${row('Feriti', wounded, 'hurt')}
    ${row('Nemici abbattuti', kills, 'kill')}
    ${row('Plotoni ancora in campo', `${plat} / ${us.length}`)}
    ${row('Assalti condotti', s.battles?.[side] ?? 0)}
  </div>`;
}

export function victoryHTML(s, mySide, { tutorial = false } = {}) {
  const w = s.winner, l = other(w);
  const me = mySide === 'red' || mySide === 'blue' ? mySide : null;
  const defeat = me && me !== w;
  const wh = HEROES[s.heroes?.[w]], lh = HEROES[s.heroes?.[l]];
  const title = !me ? `Vittoria di ${SIDE[w]}` : defeat ? 'Sconfitta' : 'Vittoria!';
  const reason = s.endReason === 'walls' ? `Nessuno difende più gli spalti: le mura sono espugnate e l'esercito ${SIDE[l]} si arrende.`
    : s.endReason === 'lifted' ? `L'esercito ${SIDE[l]} toglie l'assedio e leva il campo: le mura restano all'esercito ${SIDE[w]}.`
    : s.endReason === 'surrender' ? `Stremato dalla fame dopo il lungo assedio, l'esercito ${SIDE[l]} apre le porte e si arrende.`
    : s.endReason === 'commander'
    ? `${lh ? lh.name : 'Il comandante nemico'} è caduto con la sua scorta: l'esercito ${SIDE[l]} si sbanda.`
    : `L'esercito ${SIDE[l]} è stato annientato fino all'ultimo uomo.`;
  const portraitHero = defeat ? s.heroes?.[me] : s.heroes?.[w];
  const quote = defeat ? '«Oggi la fortuna ha voltato le spalle: domani si torna in campo.»' : (wh?.motto ?? '');
  return `${corners}
    <div class="vp-top">
      <div class="vp-portrait">${laurel(defeat)}<div class="vp-medal">${portraitHero ? heroArtSVG(portraitHero, 'vp' + portraitHero) : ''}</div></div>
      <h1 class="vp-title">${title}</h1>
      <p class="vp-sub">${defeat ? `${wh ? wh.name : 'Il nemico'} ha vinto la battaglia` : `${wh ? `${wh.name}, <i>${wh.epithet}</i>,` : `L'esercito ${SIDE[w]}`} trionfa`}
        · ${SCENARIOS[s.scenario]?.name ?? ''} · ${s.turn} ${s.turn === 1 ? 'turno' : 'turni'}</p>
      <div class="br-ribbon ${w}"><b>${reason}</b></div>
      ${quote ? `<p class="vp-quote">${quote}</p>` : ''}
    </div>
    <div class="vp-ledgers">${ledger(s, w)}<div class="vp-vs">⚔</div>${ledger(s, l)}</div>
    <div class="vp-actions">
      ${s.lastBattle ? '<button data-vp="report">📜 Rapporto dell\'ultima battaglia</button>' : ''}
      <button data-vp="field">Guarda il campo</button>
      ${s.campaign ? '<button data-vp="campaign" class="vp-main">⚑ Torna alla mappa della campagna</button>'
        : tutorial ? '<button data-vp="tutorial">↻ Rifai il tutorial</button><button data-vp="lobby" class="vp-main">⚑ Scegli una campagna</button>'
        : s.training ? '<button data-vp="training">⚒ Cambia eserciti</button><button data-vp="rematch" class="vp-main">↻ Rivincita</button>'
        : '<button data-vp="lobby" class="vp-main">Nuova partita</button>'}
    </div>`;
}
