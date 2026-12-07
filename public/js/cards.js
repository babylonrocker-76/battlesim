// Rendering delle carte (comandante, truppe, speciali) nella barra superiore.
import { typeInfo, typeName } from '/shared/troops.js';
import { SPECIAL_CARDS, HAND_SIZE } from '/shared/specialCards.js';
import { SIDE_COLOR } from './mapRenderer.js';
import { heroMiniHTML } from './heroCard.js';
import { troopMiniHTML } from './troopCard.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function troopCardHTML(u, { selected = false, active = false } = {}) {
  const info = typeInfo(u.type);
  const alive = u.men.filter(h => h > 0).length;
  const list = arr => arr.length ? arr.map(typeName).join(', ') : 'nessuno';
  const cls = ['card', u.type === 'comandante' ? 'commander' : '', selected ? 'selected' : '',
    alive === 0 ? 'dead' : '', active && u.moved && u.attacked ? 'spent' : ''].join(' ');
  const status = alive === 0 ? '☠' : active ? `${u.moved ? '' : '👣'}${u.attacked ? '' : '⚔'}` : '';
  const pips = u.men.map(h => `<i class="${h <= 0 ? 'down' : h < info.hp ? 'hurt' : ''}" title="${h}/${info.hp} PV"></i>`).join('');
  return `<div class="${cls}" data-unit="${u.id}" title="${esc(info.description)}">
    <div class="side-strip" style="background:${SIDE_COLOR[u.side]}"></div>
    <div class="head"><span class="icon">${info.icon}</span><span class="name">${esc(info.name)}</span></div>
    <div class="stats">
      <span title="Classe armatura">🛡 <b>${info.armorClass}</b></span><span title="Danno">⚔ <b>${info.damage}</b></span>
      <span title="Punti vita per uomo">❤ <b>${info.hp}</b></span><span title="Uomini vivi">👥 <b>${alive}/${info.men}</b></span>
    </div>
    <div class="tags"><span class="b" title="Bonus contro">▲ ${esc(list(info.bonusVs))}</span><br><span class="m" title="Malus contro">▼ ${esc(list(info.malusVs))}</span></div>
    <div class="men">${pips}<span class="status">${status}</span></div>
  </div>`;
}

export function specialCardHTML(c, selected) {
  if (!c) return `<div class="special-row empty">slot vuoto</div>`;
  const s = SPECIAL_CARDS[c.card];
  return `<div class="special-row ${selected ? 'selected' : ''}" data-special="${c.uid}" title="${esc(s.text)}">
    <span class="icon">${s.icon}</span><span><b>${esc(s.name)}</b><small>${esc(s.text)}</small></span>
  </div>`;
}

export function renderCardbar(els, state, mySide, sel) {
  const side = mySide === 'spectator' ? 'red' : mySide;
  const own = state.units.filter(u => u.side === side);
  const isActive = state.active === side && state.phase === 'playing';
  const cmd = own.find(u => u.type === 'comandante');
  const heroId = state.heroes?.[side];
  els.commander.innerHTML = !cmd ? '' : heroId
    ? heroMiniHTML(heroId, cmd, {
        selected: sel.unitId === cmd.id, active: isActive, used: state.heroUsed[side],
        canUse: state.stage === 'prepare' && !state.pending?.prepare?.[side] && mySide === side && !state.heroUsed[side] && cmd.men.some(h => h > 0),
      })
    : troopCardHTML(cmd, { selected: sel.unitId === cmd.id, active: isActive });
  // carte dello stesso tipo raggruppate in una pila (la più forte in cima); al passaggio
  // del mouse la pila si apre a ventaglio, e il numero seleziona tutti i plotoni del tipo
  const stacks = new Map();
  for (const u of own) if (u.type !== 'comandante') (stacks.get(u.type) ?? stacks.set(u.type, []).get(u.type)).push(u);
  const alive = u => u.men.filter(h => h > 0).length;
  const isSel = u => sel.unitId === u.id || !!sel.group?.includes(u.id);
  els.troops.innerHTML = [...stacks.values()].map(list => {
    const sorted = [...list].sort((a, b) => alive(a) - alive(b));
    const cards = sorted.map((u, i) => `<div class="stack-slot" style="--i:${i}">${troopMiniHTML(u, { selected: isSel(u), active: isActive, sideColor: SIDE_COLOR[u.side] })}</div>`).join('');
    if (list.length === 1) return cards.replace('class="stack-slot"', 'class="stack-slot solo"');
    const up = list.filter(u => alive(u) > 0).length;
    return `<div class="card-stack" style="--n:${list.length}">${cards}
      <button class="stack-count" data-stack-type="${list[0].type}" title="${list.length} plotoni di ${esc(typeName(list[0].type))}${up < list.length ? ` (${up} in campo)` : ''}: clic per selezionarli tutti">×${list.length}</button></div>`;
  }).join('');
  const hand = mySide === 'spectator' ? [] : state.hands[side];
  els.special.innerHTML = Array.from({ length: HAND_SIZE }, (_, i) => specialCardHTML(hand[i], hand[i] && sel.cardUid === hand[i].uid)).join('')
    + `<p class="special-note">Si parte senza carte: se ne trova una vincendo uno scontro${state.campaign ? ', vincendo una battaglia o espugnando una città o un castello' : ''} (al massimo ${HAND_SIZE}).</p>`;
}
