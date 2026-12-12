// Rapporto di battaglia — stile "carta da guerra": cornice in oro, stendardi
// araldici, dadi incisi negli scudi, schede di scontro come carte da gioco.
import { ENGINES } from '/shared/siege.js';
import { siegeSceneSVG } from './siegeArt.js';
import { SPECIAL_CARDS } from '/shared/specialCards.js';
import { typeName } from '/shared/troops.js';
import { HEROES } from '/shared/heroes.js';
import { troopIconSVG } from './troopArt.js';

const SIDE = { red: 'Rosso', blue: 'Blu' };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const short = t => typeName(t).replace('Fanteria pesante — ', '');
const ENAMEL = { red: ['#c0322f', '#6a0f12'], blue: ['#3463b8', '#0f2350'] };

// ---------------------------------------------------------------- icone incise
const I = {
  sword: '<path d="M4 20 L7 17 M6 18 L18 6 L20 4 L19 7 L7 19 Z M5 15 L9 19" />',
  skull: '<path d="M12 3 C7 3 4 6.5 4 10.5 C4 13 5.3 14.8 7 15.8 V19 H17 V15.8 C18.7 14.8 20 13 20 10.5 C20 6.5 17 3 12 3 Z M9 11.5 a1.6 1.6 0 1 0 .01 0 M15 11.5 a1.6 1.6 0 1 0 .01 0 M10 19 V17 M14 19 V17" />',
  drop: '<path d="M12 3 C12 3 6 10 6 14 a6 6 0 0 0 12 0 C18 10 12 3 12 3 Z" />',
  shield: '<path d="M12 3 L19 6 V11 C19 16 15.5 19.5 12 21 C8.5 19.5 5 16 5 11 V6 Z" />',
  target: '<path d="M12 4 a8 8 0 1 0 .01 0 M12 8 a4 4 0 1 0 .01 0 M12 11 a1 1 0 1 0 .01 0" />',
  axe: '<path d="M6 20 L16 6 M13 4 C17 3 21 6 20 10 C18 8 16 8 15 9 Z" />',
};
const ico = (k, cls = '') => `<svg viewBox="0 0 24 24" class="ico ${cls}" aria-hidden="true">${I[k]}</svg>`;

const filigree = `<svg viewBox="0 0 40 40" class="br-corner"><path d="M2,38 V14 C2,7 7,2 14,2 H38" fill="none" stroke="currentColor" stroke-width="2.5"/>
  <path d="M8,38 V18 C8,12 12,8 18,8 H38" fill="none" stroke="currentColor" stroke-width="1"/>
  <circle cx="14" cy="14" r="3.2" fill="currentColor"/><path d="M14,4 C18,10 10,10 14,14 C10,10 10,18 4,14" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
const corners = ['tl', 'tr', 'bl', 'br'].map(c => filigree.replace('br-corner', `br-corner ${c}`)).join('');

const crossedSwords = `<svg viewBox="0 0 64 64" class="br-swords" aria-hidden="true">
  <defs><linearGradient id="brBlade" x1="0" x2="1"><stop offset="0" stop-color="#f4f1e8"/><stop offset=".5" stop-color="#b9bcc2"/><stop offset="1" stop-color="#7d828a"/></linearGradient>
  <linearGradient id="brGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset=".45" stop-color="#d9a93a"/><stop offset="1" stop-color="#7a5410"/></linearGradient></defs>
  <g transform="rotate(45 32 32)"><rect x="30" y="4" width="4" height="40" rx="1" fill="url(#brBlade)" stroke="#2a1a08" stroke-width=".8"/><path d="M30 4 L32 0 L34 4Z" fill="#e8e6df"/>
    <rect x="22" y="43" width="20" height="4" rx="2" fill="url(#brGold)" stroke="#2a1a08" stroke-width=".8"/><rect x="30.5" y="47" width="3" height="10" fill="#5a3416"/><circle cx="32" cy="59" r="3" fill="url(#brGold)" stroke="#2a1a08" stroke-width=".8"/></g>
  <g transform="rotate(-45 32 32)"><rect x="30" y="4" width="4" height="40" rx="1" fill="url(#brBlade)" stroke="#2a1a08" stroke-width=".8"/><path d="M30 4 L32 0 L34 4Z" fill="#e8e6df"/>
    <rect x="22" y="43" width="20" height="4" rx="2" fill="url(#brGold)" stroke="#2a1a08" stroke-width=".8"/><rect x="30.5" y="47" width="3" height="10" fill="#5a3416"/><circle cx="32" cy="59" r="3" fill="url(#brGold)" stroke="#2a1a08" stroke-width=".8"/></g></svg>`;

// scudo araldico smaltato del colore dello schieramento, con un numero inciso
function heater(side, value, { win = false, small = false } = {}) {
  const [a, b] = ENAMEL[side];
  const id = `sh${side}${Math.random().toString(36).slice(2, 6)}`;
  return `<svg viewBox="0 0 100 116" class="br-heater ${small ? 'small' : ''} ${win ? 'win' : ''}">
    <defs><radialGradient id="${id}" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset=".5" stop-color="#d9a93a"/><stop offset="1" stop-color="#7a5410"/></linearGradient></defs>
    <path d="M6 6 H94 V52 C94 84 72 104 50 112 C28 104 6 84 6 52 Z" fill="url(#${id}g)" stroke="#2a1a08" stroke-width="2"/>
    <path d="M13 13 H87 V52 C87 80 68 97 50 104 C32 97 13 80 13 52 Z" fill="url(#${id})"/>
    <path d="M13 13 H87 V30 H13Z" fill="#fff" opacity=".07"/>
    <text x="50" y="62" text-anchor="middle" dominant-baseline="middle">${value}</text></svg>`;
}

function icon(type, size = 30) {
  if (type === 'comandante') {
    return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="troop-icon"><circle cx="50" cy="50" r="46" fill="#5a4214" stroke="#f2d58a" stroke-width="6"/>
      <path d="M22 66 L28 34 L41 50 L50 26 L59 50 L72 34 L78 66 Z" fill="#f2d58a" stroke="#3a2a08" stroke-width="3"/></svg>`;
  }
  return troopIconSVG(type, size);
}

// ---------------------------------------------------------------- sezioni
function banner(r, side, heroes, me) {
  const st = r.start[side], en = r.end[side];
  const lost = en.dead - st.dead, healthy = en.alive - en.wounded;
  const hero = HEROES[heroes?.[side]];
  const w = n => `${(100 * n) / en.men}%`;
  return `<div class="br-banner ${side}">
    <div class="br-pennant"><span class="br-pennant-name">${SIDE[side]}${me === side ? ' <em>(tu)</em>' : ''}</span>
      ${hero ? `<span class="br-pennant-hero">${hero.name}</span>` : ''}</div>
    <div class="br-muster">
      <div class="br-muster-n"><b>${en.alive}</b><span>/ ${st.alive} uomini in piedi</span></div>
      <div class="br-bar"><i class="ok" style="width:${w(healthy)}"></i><i class="hurt" style="width:${w(en.wounded)}"></i><i class="dead" style="width:${w(lost)}"></i><i class="gone" style="width:${w(st.dead)}"></i></div>
      <div class="br-tally"><span class="k-dead">${ico('skull')}<b>${lost}</b> caduti</span><span class="k-hurt">${ico('drop')}<b>${en.wounded}</b> feriti</span><span class="k-ok">${ico('shield')}<b>${healthy}</b> illesi</span></div>
    </div></div>`;
}

function initiative(Ini) {
  const side = s => {
    const x = Ini[s], win = Ini.first === s;
    return `<div class="br-ini ${s} ${win ? 'win' : ''}">
      ${heater(s, x.roll, { win })}
      <div class="br-ini-calc">d10 <b>${x.roll}</b>${x.parts.map(p => ` <span class="br-seal" title="${p.label}">+${p.value} ${p.label}</span>`).join('')}</div>
      <div class="br-ini-total">= <b>${x.total}</b></div>
      <div class="br-ini-tag">${win ? '+1 nel 1° scontro' : 'Senza vantaggio'}</div></div>`;
  };
  return `<div class="br-initiative">${side('red')}
    <div class="br-ini-mid">${crossedSwords}<div class="br-ini-label">Iniziativa</div><small>1d10 + bonus</small>
      ${Ini.rerolls ? `<small class="br-tie">parità: ${Ini.history.slice(0, -1).map(h => `${h.red.total}–${h.blue.total}`).join(', ')}, ritirato</small>` : ''}</div>
    ${side('blue')}</div>`;
}

function clashCard(c, Ini) {
  const ph = p => {
    const first = p.side === Ini.first;
    return `<div class="br-phase ${p.side}">
      <div class="br-phase-head"><span class="br-phase-dot"></span><b>${SIDE[p.side]}</b> colpisce${first && c.n === 1 ? ' <span class="br-seal">+1 iniziativa</span>' : ''}</div>
      <div class="br-medals">
        <div class="br-medal" title="Attacchi">${ico('sword')}<b>${p.attacks}</b><small>attacchi</small></div>
        <div class="br-medal" title="Colpi a segno">${ico('target')}<b>${p.hits}</b><small>${pct(p.hits, p.attacks)}% a segno</small></div>
        <div class="br-medal" title="Danni inflitti">${ico('axe')}<b>${p.dmg}</b><small>PV di danno</small></div>
        <div class="br-medal blood" title="Nemici uccisi">${ico('skull')}<b>${p.kills}</b><small>uccisi</small></div>
      </div></div>`;
  };
  const loss = s => `<div class="br-loss ${s}"><span class="br-loss-side">${SIDE[s]}</span>
    <span class="k-dead">${ico('skull')}${c.losses[s].dead} morti</span><span class="k-hurt">${ico('drop')}${c.losses[s].wounded} feriti</span>
    <span class="br-loss-up">${c.after[s].alive} in piedi</span></div>`;
  return `<article class="br-clash" style="--d:${0.15 + c.n * 0.2}s">
    <div class="br-clash-num"><span>${ROMAN[c.n]}</span></div>
    <div class="br-clash-title">${['', 'Primo', 'Secondo', 'Terzo'][c.n] ?? ''} scontro</div>
    ${c.phases.map(ph).join('<div class="br-clash-sep">⚔</div>')}
    <div class="br-scroll"><div class="br-scroll-title">Conta dei caduti</div>${loss('red')}${loss('blue')}</div>
  </article>`;
}

function platoons(r, side) {
  return `<div class="br-roster ${side}"><div class="br-roster-head">${SIDE[side]} · plotoni</div>
    ${r.platoons.filter(p => p.side === side).map(p => {
      const b = p.before.filter(h => h > 0).length, a = p.after.filter(h => h > 0).length;
      const wounded = p.after.filter(h => h > 0 && h < p.maxHp).length;
      const fav = Object.entries(p.targets).sort((x, y) => y[1] - x[1])[0];
      const pips = p.after.map((h, i) => `<i class="${h <= 0 ? (p.before[i] > 0 ? 'dead' : 'gone') : h < p.maxHp ? 'hurt' : 'ok'}" title="soldato ${i + 1}: ${Math.max(0, h)}/${p.maxHp} PV"></i>`).join('');
      return `<div class="br-row ${a === 0 ? 'wiped' : ''}">
        <div class="br-row-icon">${icon(p.type, 34)}</div>
        <div class="br-row-main"><div class="br-row-name">${short(p.type)} <span>${b} → <b>${a}</b></span></div><div class="pips">${pips}</div>
          <div class="br-row-aim">${fav ? `mira: ${short(fav[0])} ×${fav[1]}${p.preferred ? ' <span class="br-seal">bonus</span>' : ''}` : '—'}</div></div>
        <div class="br-row-stats">
          <span title="caduti" class="k-dead">${ico('skull')}${b - a}</span><span title="feriti" class="k-hurt">${ico('drop')}${wounded}</span>
          <span title="colpi a segno / attacchi">${ico('target')}${p.hits}/${p.attacks}</span><span title="danni inflitti">${ico('axe')}${p.dmg}</span>
          <span title="nemici uccisi" class="k-kill">${ico('sword')}${p.kills}</span></div>
      </div>`;
    }).join('')}</div>`;
}

function rollsBlock(r, units) {
  if (!r.clashes[0]?.phases[0]?.rolls) return '';
  const typeOf = id => units.find(u => u.id === id)?.type ?? r.platoons.find(p => p.id === id)?.type;
  return `<section class="br-sec"><div class="br-sec-title"><span>Il libro dei tiri</span></div>
    <div class="br-dice-legend"><span class="d hit">12<sub>5</sub></span> a segno <span class="d kill">17<sub>8</sub></span> uccide
      <span class="d miss">6</span> mancato <span class="d hit crit">20</span> colpo critico · in pedice i danni, passa sopra un dado per i dettagli</div>
    ${r.clashes.map(c => `<details class="br-rolls"><summary>${ROMAN[c.n]} · ${['', 'Primo', 'Secondo', 'Terzo'][c.n]} scontro — tutti i tiri</summary>
      ${c.phases.map(p => {
        const byU = {};
        for (const x of p.rolls) (byU[x.a] ??= []).push(x);
        return `<div class="br-rolls-phase ${p.side}"><div class="br-rolls-side">${SIDE[p.side]}</div>
          ${Object.entries(byU).map(([id, rs]) => `<div class="br-rolls-unit">${icon(typeOf(id), 20)}<span class="nm">${short(typeOf(id))}</span>
            <span class="dice">${rs.map(x => `<span class="d ${x.kill ? 'kill' : x.hit ? 'hit' : 'miss'} ${x.d20 === 20 ? 'crit' : ''} ${x.d20 === 1 ? 'fumble' : ''}"
              title="d20 ${x.d20}${x.mod ? ` ${x.mod > 0 ? '+' : ''}${x.mod}` : ''} = ${x.total} contro CA ${x.ac} (${short(typeOf(x.t))}${x.pref ? ', bersaglio con bonus' : ''})${x.hit ? ` → ${x.dmg} danni${x.dmgMod ? ` (${x.dmgMod > 0 ? '+' : ''}${x.dmgMod})` : ''}${x.kill ? ', ucciso' : ''}` : ' → mancato'}">${x.d20}${x.hit ? `<sub>${x.dmg}</sub>` : ''}</span>`).join('')}</span></div>`).join('')}</div>`;
      }).join('')}</details>`).join('')}</section>`;
}

export function battleReportHTML(r, { units = [], heroes = {}, turn, mySide, ended, winner } = {}) {
  const me = mySide === 'red' || mySide === 'blue' ? mySide : null;
  const verdict = ended ? `Vittoria dell'esercito ${SIDE[winner]}!`
    : r.winner ? `Giornata favorevole a ${SIDE[r.winner]}` : 'Esito incerto';
  const sub = me && r.winner ? (r.winner === me ? 'Le tue schiere hanno avuto la meglio' : 'Le tue schiere hanno avuto la peggio') : 'Perdite a confronto';
  return `${corners}<button class="br-close" title="Chiudi (Esc)">✕</button>
    <div class="br-body"><header class="br-head">
      <div class="br-crest">${crossedSwords}</div>
      <h2>${r.assault ? 'Assalto alle mura' : r.raid ? 'Sortita della cavalleria' : 'Battaglia campale'}</h2>
      <p>Turno ${turn ?? r.turn ?? ''} · all'assalto <b class="t-${r.attackerSide}">${SIDE[r.attackerSide]}</b> · ${r.formations ? `${SIDE.red} ${r.formations.red.name.toLowerCase()}, ${SIDE.blue} ${r.formations.blue.name.toLowerCase()}` : 'eserciti schierati in linea'}</p>
      <div class="br-ribbon ${winner ?? r.winner ?? ''}"><b>${verdict}</b><small>${sub}</small></div>
    </header>
      ${r.assault ? `<div class="siege-scene br-siege-scene">${siegeSceneSVG({ built: r.assault.built, breach: r.assault.breach, hungry: r.assault.hungry, assault: true, attacker: r.attackerSide, defender: r.assault.defender, uid: 'br' })}<div class="ss-title">${r.winner === r.attackerSide ? 'Le mura vacillano' : r.winner ? 'Gli spalti reggono' : 'Sangue sulle mura'}<small>${r.assault.turns ? `dopo ${r.assault.turns * 15} giorni d'assedio` : 'assalto senza assedio'}</small></div></div>` : ''}
      ${r.assault ? `<div class="br-siege">🏰 <b>Assalto alle mura</b>${r.assault.turns ? ` dopo ${r.assault.turns * 15} giorni d'assedio` : ' senza assedio'} · macchine: ${r.assault.built.length ? r.assault.built.map(e => `${ENGINES[e].icon} ${ENGINES[e].name.toLowerCase()}`).join(', ') : 'solo le scale'}${r.assault.breach ? ' · breccia nelle mura' : ''}${r.assault.hungry ? ' · difensori affamati' : ''}. Sulle mura combattono solo fanti e arcieri${r.assault.frontage ? `; sono saliti ${r.assault.frontage} plotoni di fanti alla volta` : ''}.</div>` : ''}
      ${r.raid ? `<div class="br-siege">🐎 <b>Sortita della cavalleria</b> ${SIDE[r.raid.side]}${r.raid.burned ? `: incendiata la macchina d'assedio (${ENGINES[r.raid.burned].name.toLowerCase()})` : ''}. I cavalieri superstiti rientrano dietro le mura.</div>` : ''}
      ${r.cardWon && SPECIAL_CARDS[r.cardWon.card] ? `<div class="br-siege">🎴 <b>Carta trovata sul campo</b>: ${SIDE[r.cardWon.side]} ottiene «${SPECIAL_CARDS[r.cardWon.card].name}».</div>` : ''}
      <section class="br-front">${banner(r, 'red', heroes, me)}${initiative(r.initiative)}${banner(r, 'blue', heroes, me)}</section>
      ${r.formations ? `<section class="br-formations">${['red', 'blue'].map(sd => `<div class="${sd}"><b>${r.formations[sd].icon} ${SIDE[sd]}: ${r.formations[sd].name}</b>
        ${r.formations[sd].notes.length ? `<ul>${r.formations[sd].notes.map(n => `<li>${n}</li>`).join('')}</ul>` : '<ul><li>nessun effetto particolare</li></ul>'}
        ${r.reveal?.[sd] ? `<div class="br-reveal">${r.reveal[sd].use === 'hero' ? `✦ Potere dell'eroe: <b>${r.reveal[sd].name}</b> — ${r.reveal[sd].text}`
          : r.reveal[sd].use === 'card' ? `${r.reveal[sd].icon} Carta: <b>${r.reveal[sd].name}</b> — ${r.reveal[sd].text}` : 'Nessun potere né carta'}</div>` : ''}</div>`).join('')}</section>` : ''}
      <section class="br-sec"><div class="br-sec-title"><span>I tre scontri</span></div>
        <p class="br-hint">Scontri simultanei: in ogni scontro tutti i soldati colpiscono insieme, preferendo i nemici contro cui hanno bonus. In mischia si colpiscono prima linea e ali; le retrovie solo a linea rotta o aggirando un fianco scoperto. La riserva entra dal 2° scontro. Il comandante resta in seconda linea finché non cade metà dei suoi plotoni.</p>
        <div class="br-clashes">${r.clashes.map(c => clashCard(c, r.initiative)).join('')}
          ${r.clashes.length < 3 ? `<article class="br-clash over"><div class="br-clash-num"><span>✠</span></div><div class="br-clash-title">Campo sgombro</div>
            <p>La battaglia è finita dopo ${r.clashes.length} ${r.clashes.length === 1 ? 'scontro' : 'scontri'}: uno schieramento è stato annientato.</p></article>` : ''}</div></section>
      <section class="br-sec"><div class="br-sec-title"><span>Ruolo dei plotoni</span></div>
        <p class="br-hint">Un pallino per soldato: <i class="pip ok"></i> illeso <i class="pip hurt"></i> ferito <i class="pip dead"></i> caduto in battaglia <i class="pip gone"></i> già caduto</p>
        <div class="br-rosters">${platoons(r, 'red')}${platoons(r, 'blue')}</div></section>
      ${rollsBlock(r, units)}
      <p class="br-rules">1d20 + modificatori contro la CA · bonus vs: +2 al colpire e +1 al danno · malus vs: −2 e −1 (provvisori) · cavalleria contro arcieri: malus a distanza (1° scontro), bonus in mischia · il 20 colpisce sempre, l'1 manca sempre</p>
    </div>`;
}

// breve riepilogo per il pannello laterale
export function battleSummaryHTML(r) {
  const lost = s => r.end[s].dead - r.start[s].dead;
  const row = s => `<div class="br-mini-row ${s}"><span class="br-mini-side">${SIDE[s]}</span>
    <span class="k-dead">${ico('skull')}${lost(s)}</span><span class="k-hurt">${ico('drop')}${r.end[s].wounded}</span><span class="br-mini-up">${r.end[s].alive} in piedi</span></div>`;
  return `<div class="br-mini">${row('red')}${row('blue')}
    <div class="br-mini-foot">Iniziativa ${r.initiative.red.total}–${r.initiative.blue.total} · ${r.clashes.length} scontri · ${r.winner ? `meglio ${SIDE[r.winner]}` : 'esito incerto'}</div></div>`;
}
