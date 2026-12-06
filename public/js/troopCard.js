import { TROOP_TYPES, typeName } from '/shared/troops.js';
import { troopArtSVG, troopIconSVG, TROOP_STYLE, METAL } from './troopArt.js';

const corner = `<svg viewBox="0 0 40 40" class="hc-corner"><path d="M2,38 V14 C2,7 7,2 14,2 H38" fill="none" stroke="currentColor" stroke-width="2.5"/>
  <path d="M8,38 V18 C8,12 12,8 18,8 H38" fill="none" stroke="currentColor" stroke-width="1"/>
  <circle cx="14" cy="14" r="3.2" fill="currentColor"/></svg>`;
const corners = ['tl', 'tr', 'bl', 'br'].map(c => corner.replace('hc-corner', `hc-corner ${c}`)).join('');

const FOOT = `<svg viewBox="0 0 20 28" class="man"><circle cx="10" cy="5" r="4.2"/><path d="M5,4 Q10,-2 15,4 L15,6 L5,6Z" opacity=".9"/>
  <path d="M4,11 Q10,8 16,11 L15,20 L12,20 L11,27 L9,27 L8,20 L5,20Z"/></svg>`;
const RIDER = `<svg viewBox="0 0 32 28" class="man rider"><path d="M3,27 L5,17 C6,13 10,11 14,12 L22,12 C24,10 25,7 24,4 L28,6 L30,11 C30,13 28,13 27,12 L25,15 L25,20 L27,27 L25,27 L22,20 L12,20 L9,27 L7,27 L8,20 C6,20 5,22 5,27Z"/>
  <circle cx="15" cy="3.5" r="3"/><path d="M12,7 L18,7 L18,12 L12,12Z"/></svg>`;
const ICON = {
  ca: `<svg viewBox="0 0 24 26"><path d="M2,2 H22 V12 C22,19 16,23 12,25 C8,23 2,19 2,12Z"/></svg>`,
  dmg: `<svg viewBox="0 0 24 26"><path d="M12,1 L22.4,7 V19 L12,25 L1.6,19 V7Z"/><path d="M12,1 L12,6 M22.4,7 L18,9 M22.4,19 L18,17 M12,25 V20 M1.6,19 L6,17 M1.6,7 L6,9 M12,6 L18,9 V17 L12,20 L6,17 V9Z" fill="none" stroke="currentColor" stroke-width=".7" opacity=".7"/></svg>`,
  hp: `<svg viewBox="0 0 24 22"><path d="M12,21 C2,14 0,9 2,5 C4,1 9,1 12,5 C15,1 20,1 22,5 C24,9 22,14 12,21Z"/></svg>`,
};

function chips(list, cls) {
  if (!list.length) return `<span class="tc-chip none">nessuno</span>`;
  return list.map(t => `<span class="tc-chip ${cls}">${troopIconSVG(t, 20)}${typeName(t).replace('Fanteria pesante — ', '')}</span>`).join('');
}

function styleVars(type) {
  const st = TROOP_STYLE[type], m = METAL[st.tier];
  return `--hc-bg1:${st.bg1};--hc-bg2:${st.bg2};--hc-accent:${st.accent};--hc-glow:${st.glow};--m1:${m.m1};--m2:${m.m2};--m3:${m.m3}`;
}

// Carta truppa grande (galleria, dettaglio)
export function troopCardHTML(type) {
  const t = TROOP_TYPES[type], st = TROOP_STYLE[type];
  const unit = t.mounted ? 'cavalieri' : 'uomini';
  const men = Array.from({ length: t.men }, () => (t.mounted ? RIDER : FOOT)).join('');
  const short = t.name.replace('Fanteria pesante — ', '');
  return `<article class="hero-card troop-card tier-${st.tier}" data-troop="${type}" style="${styleVars(type)}">
    <div class="hc-inner">
      ${corners}
      <div class="hc-ribbon"><span>${st.rank} · ${st.kind}</span></div>
      <div class="hc-art">${troopArtSVG(type)}</div>
      <header class="hc-title"><h3>${short}</h3><p>${t.name.includes('—') ? 'Fanteria pesante' : st.kind}</p></header>
      <div class="tc-men" title="Un plotone = una carta = un segnalino sulla mappa">
        <div class="tc-men-row">${men}</div>
        <div class="tc-men-label">Plotone di <b>${t.men} ${unit}</b></div>
      </div>
      <ul class="tc-stats">
        <li class="ca" title="Classe armatura: il tiro d'attacco nemico deve raggiungerla"><i>${ICON.ca}</i><b>${t.armorClass}</b><small>Classe armatura</small></li>
        <li class="dmg" title="Danno inflitto da ogni colpo"><i>${ICON.dmg}</i><b>${t.damage}</b><small>Danno</small></li>
        <li class="hp" title="Punti vita di ciascun uomo"><i>${ICON.hp}</i><b>${t.hp}</b><small>PV per uomo</small></li>
      </ul>
      <section class="tc-vs bonus"><h4>▲ Bonus contro</h4><div>${chips(t.bonusVs, 'b')}</div></section>
      <section class="tc-vs malus"><h4>▼ Malus contro</h4><div>${chips(t.malusVs, 'm')}</div></section>
      <footer class="hc-motto">${t.description}</footer>
      <div class="tc-foot">Movimento ${t.move} · Gittata ${t.range} <em>(provvisori)</em></div>
      <div class="hc-shine"></div>
    </div>
  </article>`;
}

// Carta compatta nella barra in alto (una per plotone): formato verticale da carta da gioco
export function troopMiniHTML(u, { selected, active, sideColor }) {
  const t = TROOP_TYPES[u.type];
  const alive = u.men.filter(h => h > 0).length;
  const pips = u.men.map(h => `<i class="${h <= 0 ? 'down' : h < t.hp ? 'hurt' : ''}" title="${h}/${t.hp} PV"></i>`).join('');
  const status = alive === 0 ? '☠' : active ? `${u.moved ? '' : '👣'}${u.attacked ? '' : '⚔'}` : '';
  const vs = (list, cls) => list.map(x => `<span title="${cls === 'b' ? 'Bonus' : 'Malus'} contro ${typeName(x)}">${troopIconSVG(x, 13)}</span>`).join('') || '<span class="none">—</span>';
  return `<div class="card troop-mini tier-${TROOP_STYLE[u.type].tier} ${selected ? 'selected' : ''} ${alive ? '' : 'dead'} ${active && u.moved && u.attacked ? 'spent' : ''}"
    data-unit="${u.id}" style="${styleVars(u.type)};--side:${sideColor}" title="${t.name} — ${t.description}">
    <div class="tm-name">${t.name.replace('Fanteria pesante — ', '')}</div>
    <button class="hm-info" data-troop-info="${u.type}" title="Mostra la carta">ⓘ</button>
    <span class="tm-status">${status}</span>
    <div class="tm-emblem">${troopIconSVG(u.type, 50)}</div>
    <div class="tm-stats">
      <span class="ca" title="Classe armatura">${ICON.ca}<b>${t.armorClass}</b></span>
      <span class="dmg" title="Danno">${ICON.dmg}<b>${t.damage}</b></span>
      <span class="hp" title="PV per uomo">${ICON.hp}<b>${t.hp}</b></span>
    </div>
    <div class="tm-men" title="${t.mounted ? 'Cavalieri' : 'Uomini'} vivi nel plotone">${t.mounted ? '🐎' : '👥'} <b>${alive}/${t.men}</b> ${t.mounted ? 'cavalieri' : 'uomini'}</div>
    <div class="tm-vs"><span class="lbl b">▲</span>${vs(t.bonusVs, 'b')}</div>
    <div class="tm-vs"><span class="lbl m">▼</span>${vs(t.malusVs, 'm')}</div>
    <div class="men">${pips}</div>
  </div>`;
}
