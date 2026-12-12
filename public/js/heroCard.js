import { HEROES } from '/shared/heroes.js';
import { COMMANDER } from '/shared/troops.js';
import { heroArtSVG } from './heroArt.js';

const corner = `<svg viewBox="0 0 40 40" class="hc-corner"><path d="M2,38 V14 C2,7 7,2 14,2 H38" fill="none" stroke="currentColor" stroke-width="2.5"/>
  <path d="M8,38 V18 C8,12 12,8 18,8 H38" fill="none" stroke="currentColor" stroke-width="1"/>
  <circle cx="14" cy="14" r="3.2" fill="currentColor"/><path d="M14,4 C18,10 10,10 14,14 C10,10 10,18 4,14" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;

// Carta eroe grande (galleria, lobby, dettaglio)
export function heroCardHTML(id, { used = false, selectable = false, selected = false } = {}) {
  const h = HEROES[id], s = h.stats, p = h.palette;
  return `<article class="hero-card ${used ? 'used' : ''} ${selectable ? 'selectable' : ''} ${selected ? 'selected' : ''}" data-hero="${id}"
    style="--hc-bg1:${p.bg1};--hc-bg2:${p.bg2};--hc-accent:${p.accent};--hc-glow:${p.glow}">
    <div class="hc-inner">
      ${corner.replace('hc-corner', 'hc-corner tl')}${corner.replace('hc-corner', 'hc-corner tr')}
      ${corner.replace('hc-corner', 'hc-corner bl')}${corner.replace('hc-corner', 'hc-corner br')}
      <div class="hc-ribbon"><span>${h.rarity} · ${h.theatre === 'crociata' ? 'Principe crociato' : 'Capitano di ventura'}</span></div>
      <div class="hc-art">${heroArtSVG(id)}</div>
      <header class="hc-title"><h3>${h.name}</h3><p>${h.epithet}</p><p class="hc-years">${h.years} · ${h.company}</p></header>
      <ul class="hc-stats">
        <li title="Classe armatura"><b>${s.armorClass}</b><small>CA</small></li>
        <li title="Danno"><b>${s.damage}</b><small>Danno</small></li>
        <li title="Punti vita per uomo"><b>${s.hp}</b><small>PV</small></li>
        <li title="Movimento"><b>${s.move}</b><small>Mov</small></li>
        <li title="Uomini di scorta"><b>${COMMANDER.men}</b><small>Scorta</small></li>
      </ul>
      <section class="hc-ability passive"><h4><span>${h.theatre === 'crociata' ? '✠' : '⚜'}</span> ${h.passive.name}</h4><p>${h.passive.text}</p></section>
      <section class="hc-ability active"><h4><span>✦</span> ${h.active.name} <em>1 volta per battaglia</em></h4><p>${h.active.text}</p></section>
      <footer class="hc-motto">${h.motto}</footer>
      <div class="hc-shine"></div>
    </div>
  </article>`;
}

// Carta eroe compatta per lo slot del comandante (barra in alto), formato verticale
export function heroMiniHTML(id, u, { selected, used, canUse, active }) {
  const h = HEROES[id], p = h.palette;
  const alive = u.men.filter(x => x > 0).length;
  const pips = u.men.map(x => `<i class="${x <= 0 ? 'down' : x < h.stats.hp ? 'hurt' : ''}"></i>`).join('');
  return `<div class="card hero-mini ${selected ? 'selected' : ''} ${alive ? '' : 'dead'}" data-unit="${u.id}"
    style="--hc-bg1:${p.bg1};--hc-bg2:${p.bg2};--hc-accent:${p.accent}" title="${h.name} — ${h.passive.name}: ${h.passive.text}">
    <div class="hm-art">${heroArtSVG(id)}</div>
    <button class="hm-info" data-hero-info="${id}" title="Mostra la carta">ⓘ</button>
    <span class="tm-status">${active ? `${u.moved ? '' : '👣'}${u.attacked ? '' : '⚔'}` : ''}</span>
    <div class="hm-name">${h.name}</div>
    <div class="hm-stats"><span>🛡<b>${h.stats.armorClass}</b></span><span>⚔<b>${h.stats.damage}</b></span><span>👥<b>${alive}/${u.men.length}</b></span></div>
    <div class="men">${pips}</div>
    <button class="hm-use" data-hero-use ${canUse ? '' : 'disabled'} title="${h.active.name}: ${h.active.text}">${used ? 'Abilità usata' : '✦ ' + h.active.name}</button>
  </div>`;
}

// Inclinazione 3D + riflesso che segue il mouse
export function enableTilt(root = document) {
  root.addEventListener('pointermove', e => {
    const c = e.target.closest?.('.hero-card'); if (!c) return;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    c.style.setProperty('--rx', `${(0.5 - y) * 12}deg`); c.style.setProperty('--ry', `${(x - 0.5) * 14}deg`);
    c.style.setProperty('--mx', `${x * 100}%`); c.style.setProperty('--my', `${y * 100}%`);
  });
  root.addEventListener('pointerout', e => {
    const c = e.target.closest?.('.hero-card');
    if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); }
  });
}
