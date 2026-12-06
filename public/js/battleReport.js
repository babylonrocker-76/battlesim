// Rapporto di battaglia: pannello illustrato con iniziativa, i 3 scontri,
// perdite per esercito e per plotone, e il dettaglio di ogni tiro.
import { typeName } from '/shared/troops.js';
import { troopIconSVG } from './troopArt.js';

const SIDE = { red: 'Rosso', blue: 'Blu' };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const other = s => (s === 'red' ? 'blue' : 'red');
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const short = t => typeName(t).replace('Fanteria pesante — ', '');

function icon(type, size = 26) {
  if (type === 'comandante') {
    return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="troop-icon"><circle cx="50" cy="50" r="46" fill="#5a4214" stroke="#f2d58a" stroke-width="6"/>
      <path d="M22 66 L28 34 L41 50 L50 26 L59 50 L72 34 L78 66 Z" fill="#f2d58a" stroke="#3a2a08" stroke-width="3"/></svg>`;
  }
  return troopIconSVG(type, size);
}

// d10 stilizzato (pentagono) con il risultato
function d10(value, side, win) {
  return `<svg viewBox="0 0 100 100" class="die ${side} ${win ? 'win' : ''}">
    <polygon points="50,4 95,38 80,94 20,94 5,38" class="face"/>
    <polyline points="5,38 50,52 95,38 M50,52 50,94" class="edge"/>
    <text x="50" y="${value >= 10 ? 46 : 46}" text-anchor="middle" dominant-baseline="middle">${value}</text></svg>`;
}

function initiativeBlock(I) {
  const side = s => {
    const x = I[s], win = I.first === s;
    return `<div class="br-init-side ${s} ${win ? 'win' : ''}">
      <div class="br-side-name">${SIDE[s]}</div>
      ${d10(x.roll, s, win)}
      <div class="br-chips">${x.parts.map(p => `<span class="chip plus">${p.label} +${p.value}</span>`).join('') || '<span class="chip">nessun bonus</span>'}</div>
      <div class="br-total">Totale <b>${x.total}</b></div>
      ${win ? '<div class="br-first">⚔ Colpisce per primo</div>' : '<div class="br-second">Risponde</div>'}
    </div>`;
  };
  return `<section class="br-sec br-init"><h4>Iniziativa <small>1d10 + bonus</small></h4>
    <div class="br-init-row">${side('red')}<div class="br-vs">VS</div>${side('blue')}</div>
    ${I.rerolls ? `<p class="br-note">Parità: ritirato ${I.rerolls} ${I.rerolls === 1 ? 'volta' : 'volte'} (${I.history.slice(0, -1).map(h => `${h.red.total}–${h.blue.total}`).join(', ')}).</p>` : ''}
  </section>`;
}

// barra uomini: sani / feriti / caduti (prima della battaglia vs dopo)
function forceBar(c, start) {
  const healthy = c.alive - c.wounded;
  const fallen = c.dead - start.dead;
  const w = n => `${(100 * n) / c.men}%`;
  return `<div class="br-bar" title="${healthy} sani, ${c.wounded} feriti, ${fallen} caduti in battaglia">
    <i class="ok" style="width:${w(healthy)}"></i><i class="hurt" style="width:${w(c.wounded)}"></i>
    <i class="dead" style="width:${w(fallen)}"></i><i class="gone" style="width:${w(start.dead)}"></i></div>`;
}

function forcesBlock(r) {
  const row = s => {
    const st = r.start[s], en = r.end[s];
    const lost = en.dead - st.dead;
    return `<div class="br-force ${s}">
      <div class="br-force-head"><b>${SIDE[s]}</b><span>${st.alive} → <b>${en.alive}</b> uomini</span></div>
      ${forceBar(en, st)}
      <div class="br-force-nums"><span class="k-dead">☠ ${lost} caduti</span><span class="k-hurt">✚ ${en.wounded} feriti</span>
        <span class="k-ok">⛨ ${en.alive - en.wounded} illesi</span><span class="muted">perdite ${pct(lost, st.alive)}%</span></div>
    </div>`;
  };
  return `<section class="br-sec"><h4>Forze in campo</h4>${row('red')}${row('blue')}
    <div class="br-legend"><span><i class="ok"></i>illesi</span><span><i class="hurt"></i>feriti</span><span><i class="dead"></i>caduti in questa battaglia</span><span><i class="gone"></i>già caduti</span></div></section>`;
}

function clashCard(c, I) {
  const ph = p => {
    const first = p.side === I.first;
    return `<div class="br-phase ${p.side}">
      <div class="br-phase-head">${first ? '⚔' : '↺'} <b>${SIDE[p.side]}</b> ${first ? 'attacca' : 'risponde'}</div>
      <dl><dt>Attacchi</dt><dd>${p.attacks}</dd>
        <dt>A segno</dt><dd>${p.hits} <small>(${pct(p.hits, p.attacks)}%)</small></dd>
        <dt>Danni</dt><dd>${p.dmg} PV</dd>
        <dt>Uccisi</dt><dd class="k-dead">${p.kills}</dd></dl>
      <div class="br-hitbar"><i style="width:${pct(p.hits, p.attacks)}%"></i></div>
    </div>`;
  };
  const loss = s => `<div class="br-loss ${s}"><b>${SIDE[s]}</b><span class="k-dead">☠ ${c.losses[s].dead}</span><span class="k-hurt">✚ ${c.losses[s].wounded}</span>
    <span class="muted">${c.after[s].alive} in piedi</span></div>`;
  return `<article class="br-clash" style="--d:${c.n * 0.18}s">
    <header>${ROMAN[c.n]} <span>scontro</span></header>
    ${c.phases.map(ph).join('')}
    <footer><div class="br-loss-title">Morti e feriti a fine scontro</div>${loss('red')}${loss('blue')}</footer>
  </article>`;
}

function platoonTable(r, side) {
  const rows = r.platoons.filter(p => p.side === side).map(p => {
    const b = p.before.filter(h => h > 0).length, a = p.after.filter(h => h > 0).length;
    const wounded = p.after.filter(h => h > 0 && h < p.maxHp).length;
    const fav = Object.entries(p.targets).sort((x, y) => y[1] - x[1])[0];
    const pips = p.after.map((h, i) => `<i class="${h <= 0 ? (p.before[i] > 0 ? 'dead' : 'gone') : h < p.maxHp ? 'hurt' : 'ok'}" title="PV ${h}/${p.maxHp}"></i>`).join('');
    return `<tr class="${a === 0 ? 'wiped' : ''}">
      <td class="who">${icon(p.type, 24)}<span>${short(p.type)}<span class="pips">${pips}</span></span></td>
      <td>${b}→<b>${a}</b></td><td class="k-dead">${b - a}</td><td class="k-hurt">${wounded}</td>
      <td>${p.attacks}</td><td>${p.hits} <small>${pct(p.hits, p.attacks)}%</small></td><td>${p.dmg}</td><td class="k-dead">${p.kills}</td>
      <td class="tg">${fav ? `${short(fav[0])} ×${fav[1]}${p.preferred ? ' <span class="chip plus" title="bersaglio scelto per il bonus">bonus</span>' : ''}` : '—'}</td></tr>`;
  }).join('');
  return `<div class="br-table-wrap ${side}"><div class="br-table-title">${SIDE[side]}</div>
    <table class="br-table"><thead><tr><th>Plotone</th><th>Uomini</th><th>☠</th><th>✚</th><th>Att.</th><th>Colpi</th><th>Danni</th><th>Uccisi</th><th>Bersaglio</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

function rollsBlock(r, units) {
  if (!r.clashes[0]?.phases[0]?.rolls) return '';
  const typeOf = id => units.find(u => u.id === id)?.type ?? r.platoons.find(p => p.id === id)?.type;
  const html = r.clashes.map(c => `<details class="br-rolls"><summary>${ROMAN[c.n]} scontro — tutti i tiri</summary>
    ${c.phases.map(p => {
      const byU = {};
      for (const x of p.rolls) (byU[x.a] ??= []).push(x);
      return `<div class="br-rolls-phase ${p.side}"><b>${SIDE[p.side]}</b>
        ${Object.entries(byU).map(([id, rs]) => `<div class="br-rolls-unit">${icon(typeOf(id), 18)}<span class="nm">${short(typeOf(id))}</span>
          <span class="dice">${rs.map(x => `<span class="d ${x.kill ? 'kill' : x.hit ? 'hit' : 'miss'} ${x.d20 === 20 ? 'crit' : ''} ${x.d20 === 1 ? 'fumble' : ''}"
            title="d20 ${x.d20}${x.mod ? ` ${x.mod > 0 ? '+' : ''}${x.mod}` : ''} = ${x.total} contro CA ${x.ac} (${short(typeOf(x.t))}${x.pref ? ', bersaglio con bonus' : ''})${x.hit ? ` → ${x.dmg} danni${x.dmgMod ? ` (${x.dmgMod > 0 ? '+' : ''}${x.dmgMod})` : ''}${x.kill ? ', ucciso' : ''}` : ' → mancato'}">${x.d20}${x.hit ? `<sub>${x.dmg}</sub>` : ''}</span>`).join('')}</span></div>`).join('')}</div>`;
    }).join('')}</details>`).join('');
  return `<section class="br-sec"><h4>Dettaglio dei tiri <small>d20 · in pedice i danni · passa sopra un dado per i dettagli</small></h4>
    <div class="br-legend dice-legend"><span class="d hit">12<sub>5</sub></span> a segno <span class="d kill">17<sub>8</sub></span> uccide <span class="d miss">6</span> mancato <span class="d hit crit">20</span> critico</div>
    ${html}</section>`;
}

export function battleReportHTML(r, { units = [], turn, mySide, ended, winner } = {}) {
  const verdict = r.winner
    ? `Giornata favorevole a <b class="side-${r.winner}">${SIDE[r.winner]}</b>`
    : 'Esito incerto: perdite pari';
  const me = mySide === 'red' || mySide === 'blue' ? mySide : null;
  return `<div class="br-head">
      <div class="br-title"><span class="br-crest">⚔</span><div><h2>Battaglia campale</h2>
        <p>Turno ${turn ?? r.turn ?? ''} · attacca <b class="side-${r.attackerSide}">${SIDE[r.attackerSide]}</b> · eserciti schierati in linea</p></div></div>
      <div class="br-verdict ${r.winner ?? ''}">${ended ? `Vittoria dell'esercito <b>${SIDE[winner]}</b>!` : verdict}
        ${me && r.winner ? `<small>${r.winner === me ? 'Le tue truppe hanno avuto la meglio.' : 'Le tue truppe hanno avuto la peggio.'}</small>` : ''}</div>
      <button class="br-close" title="Chiudi">✕</button>
    </div>
    <div class="br-body">
      <div class="br-top">${initiativeBlock(r.initiative)}${forcesBlock(r)}</div>
      <section class="br-sec"><h4>I tre scontri <small>ogni soldato colpisce un nemico (preferendo quelli contro cui ha bonus), poi l'avversario risponde</small></h4>
        <div class="br-clashes">${r.clashes.map(c => clashCard(c, r.initiative)).join('')}
        ${r.clashes.length < 3 ? `<article class="br-clash over"><header>Fine</header><p>Battaglia conclusa dopo ${r.clashes.length} ${r.clashes.length === 1 ? 'scontro' : 'scontri'}: uno schieramento è stato annientato.</p></article>` : ''}</div></section>
      <section class="br-sec"><h4>Plotoni <small>pallini: ogni soldato (verde illeso, giallo ferito, rosso caduto ora, grigio già caduto)</small></h4>
        <div class="br-tables">${platoonTable(r, 'red')}${platoonTable(r, 'blue')}</div></section>
      ${rollsBlock(r, units)}
      <p class="br-rules">Regole: 1d20 + modificatori contro la CA; bonus vs = +2 al colpire e +1 al danno, malus vs = −2 e −1 (valori provvisori). 20 colpisce sempre, 1 manca sempre.</p>
    </div>`;
}

// breve riepilogo per il pannello laterale
export function battleSummaryHTML(r) {
  const lost = s => r.end[s].dead - r.start[s].dead;
  return `<div class="br-mini">
    <div class="br-mini-row"><span class="side-red">Rosso</span><b>☠ ${lost('red')}</b><span>✚ ${r.end.red.wounded}</span><span class="muted">${r.end.red.alive} in piedi</span></div>
    <div class="br-mini-row"><span class="side-blue">Blu</span><b>☠ ${lost('blue')}</b><span>✚ ${r.end.blue.wounded}</span><span class="muted">${r.end.blue.alive} in piedi</span></div>
    <div class="muted">Iniziativa ${r.initiative.red.total}–${r.initiative.blue.total} · ${r.clashes.length} scontri · ${r.winner ? `meglio ${SIDE[r.winner]}` : 'esito incerto'}</div>
  </div>`;
}
