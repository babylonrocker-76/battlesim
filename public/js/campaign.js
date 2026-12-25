// Mappa della campagna: zoom, trascinamento, marcia degli eserciti dei condottieri,
// contatto col nemico -> battaglia tattica con gli eserciti schierati.
import { center, pixelToHex, distance } from '/shared/hex.js';
import { HEROES, HERO_IDS } from '/shared/heroes.js';
import { generateCampaignMap, campaignReach, pathTo, movePointsFor, campaignTerrainInfo, battleScenarioFor, theatreOf } from '/shared/campaignMap.js';
import { SCENARIOS } from '/shared/scenarios.js';
import { renderCampaign, CHEX, hexPath } from './campaignRenderer.js';
import { GAME_TITLE } from './title.js';
import { loadMap, saveMap } from './mapCache.js';
import { heroArtSVG } from './heroArt.js';
import { sound } from './audio.js';
import { ECONOMY, RECRUITABLE, maxHp, fullMen, refillCost, newPlatoonCost } from '/shared/economy.js';
import { typeInfo, typeName } from '/shared/troops.js';
import { REALMS, REALM_IDS, relation } from '/shared/realms.js';
import { armyRealm, cityMaster, masterName, cityStance, reachOf, targetsOf, garrisonMen, SERVICE, GLORY_TITLES } from '/shared/campaignRules.js';
import { openSaveDialog } from './saveUI.js';
import { ENGINES } from '/shared/siege.js';
import { initHelp } from './help.js';
import { startCampaignTour } from './campaignTour.js';
import { buildRealmLayer, realmSignature, masterColor } from './realmOverlay.js';

const $ = s => document.querySelector(s);
const socket = io();
const S = CHEX;

function newToken() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.random() * 256;
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}
let token = localStorage.getItem('bs-token');
if (!token) { token = newToken(); localStorage.setItem('bs-token', token); }

// la mappa si genera quando si sa quale campagna è (Italia o crociata)
let map = null, TH = null;
const app = { state: null, hero: null, hover: null, target: null, anim: new Map(), terrain: null, showBorders: localStorage.getItem('bs-borders') !== '0', realmLayer: null, realmSig: null };
window.bsCampaign = app;
const TOUR_KEY = 'bs-tour-campagna'; // passo raggiunto nel tutorial, oppure 'fatto'

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600);
}
const unlockAudio = () => sound.unlock();
addEventListener('pointerdown', unlockAudio, { once: true });

// ------------------------------------------------------------------ camera
const canvas = $('#cmap'), ctx = canvas.getContext('2d');
let mapW = 1, mapH = 1;
const cam = { zoom: 1, ox: 0, oy: 0, dpr: 1, min: 0.3, max: 3 };
window.bsCam = cam;
const viewW = () => canvas.width / cam.dpr, viewH = () => canvas.height / cam.dpr;
function resizeCanvas() {
  const wrap = $('#mapwrap');
  cam.dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(wrap.clientWidth * cam.dpr); canvas.height = Math.round(wrap.clientHeight * cam.dpr);
  canvas.style.width = wrap.clientWidth + 'px'; canvas.style.height = wrap.clientHeight + 'px';
  cam.min = Math.min(viewW() / mapW, viewH() / mapH) * 0.95;
}
function clampCam() {
  const W = viewW(), H = viewH(), mw = mapW * cam.zoom, mh = mapH * cam.zoom;
  cam.ox = mw <= W ? (W - mw) / 2 : Math.min(0, Math.max(W - mw, cam.ox));
  cam.oy = mh <= H ? (H - mh) / 2 : Math.min(0, Math.max(H - mh, cam.oy));
}
function zoomAt(f, sx, sy) {
  const z = Math.min(cam.max, Math.max(cam.min, cam.zoom * f));
  cam.ox = sx - (sx - cam.ox) * (z / cam.zoom); cam.oy = sy - (sy - cam.oy) * (z / cam.zoom);
  cam.zoom = z; clampCam();
}
function centerOn(col, row, zoom = cam.zoom) {
  const p = center(col, row, S);
  cam.zoom = Math.min(cam.max, Math.max(cam.min, zoom));
  cam.ox = viewW() / 2 - p.x * cam.zoom; cam.oy = viewH() / 2 - p.y * cam.zoom; clampCam();
}
function fit() { cam.zoom = cam.min; clampCam(); }
resizeCanvas(); fit();
addEventListener('resize', () => {
  const cx = (viewW() / 2 - cam.ox) / cam.zoom, cy = (viewH() / 2 - cam.oy) / cam.zoom;
  resizeCanvas(); cam.zoom = Math.max(cam.zoom, cam.min);
  cam.ox = viewW() / 2 - cx * cam.zoom; cam.oy = viewH() / 2 - cy * cam.zoom; clampCam();
});
const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
canvas.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());
// trascinamento (qualsiasi tasto o un dito) e pizzico (due dita)
const pointers = new Map();
let drag = null, dragged = false, pinch = null;
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, local(e));
  if (pointers.size === 1) { dragged = false; drag = { ...local(e), ox: cam.ox, oy: cam.oy }; }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.zoom }; drag = null; }
});
canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, local(e));
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    zoomAt((pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d) / cam.zoom, (a.x + b.x) / 2, (a.y + b.y) / 2); dragged = true; return;
  }
  if (!drag) return;
  const p = local(e), dx = p.x - drag.x, dy = p.y - drag.y;
  if (!dragged && Math.hypot(dx, dy) > 5) { dragged = true; canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging'); $('#c-target').hidden = true; }
  if (dragged) { cam.ox = drag.ox + dx; cam.oy = drag.oy + dy; clampCam(); }
});
const endPointer = e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!pointers.size) { drag = null; canvas.classList.remove('dragging'); }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
$('#map-controls').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.z === 'in') zoomAt(1.3, viewW() / 2, viewH() / 2);
  if (b.dataset.z === 'out') zoomAt(0.77, viewW() / 2, viewH() / 2);
  if (b.dataset.z === 'fit') fit();
  if (b.dataset.z === 'me' && selArmy()) centerOn(selArmy().col, selArmy().row, Math.max(cam.zoom, 1.1));
  if (b.dataset.z === 'borders') { app.showBorders = !app.showBorders; localStorage.setItem('bs-borders', app.showBorders ? '1' : '0'); b.classList.toggle('on', app.showBorders); }
});

// ------------------------------------------------------------------ stato e regole lato client
// esercito principale (oro, gloria, condotta) ed esercito selezionato (principale o di un luogotenente)
const myArmy = () => app.state?.armies.find(a => a.hero === app.hero && !a.sub);
const myArmies = () => app.state?.armies.filter(a => a.hero === app.hero) ?? [];
const selArmy = () => myArmies().find(a => a.id === app.sel) ?? myArmy();
const armyLabel = a => a.sub ? `${a.leader} (luogotenente)` : HEROES[a.hero]?.name;
const armyAt = (col, row) => app.state?.armies.find(a => a.col === col && a.row === row);
function myReach() {
  const me = selArmy();
  if (!me || me.status !== 'ready' || me.mp <= 0 || me.done) return null;
  return reachOf(map, app.state, me);
}
// bersagli di oggi (eserciti nemici e città da assaltare), ricalcolati solo quando serve
let targetsCache = { st: null, reach: null, t: { armies: new Set(), cities: new Set() } };
function targets(reach) {
  if (!reach) return { armies: new Set(), cities: new Set() };
  if (targetsCache.st === app.state && targetsCache.reach === reach) return targetsCache.t;
  const t = targetsOf(map, app.state, selArmy(), reach);
  targetsCache = { st: app.state, reach, t };
  return t;
}
let reachCache = { st: null, r: null };
function reachNow() {
  if (reachCache.st !== app.state) reachCache = { st: app.state, r: myReach() };
  return reachCache.r;
}
function approachPath(reach, foe) {
  let best = null;
  for (const n of reach.values()) if (distance(n, foe) === 1 && (!best || n.cost < best.cost)) best = n;
  return best ? [...pathTo(reach, best.col, best.row), { col: foe.col, row: foe.row }] : null;
}
const KIND = { city: 'città', castle: 'castello', fortress: 'fortezza' };
const realmTag = r => r ? `<span class="realm-tag" style="--rc:${REALMS[r].color};--ri:${REALMS[r].ink}">${REALMS[r].emblem} ${REALMS[r].short}</span>` : '';
const towerAt = (col, row) => map.towers?.find(t => t.col === col && t.row === row);
const cityEffects = c => (app.state?.effects ?? []).filter(e => e.city === c.id);
const STANCE_TEXT = {
  own: '<span class="ok">tua signoria</span>',
  friendly: '<span class="ok">amica: puoi entrare e arruolare</span>',
  capture: '<span class="bad">indifesa: entra per prenderla</span>',
  assault: '<span class="bad">nemica: ⚔ assalto alla guarnigione</span>',
  forbidden: '<span class="muted">in pace col tuo signore: non attaccabile</span>',
};

function eventHex(e) {
  if (!map) return null;
  const p = local(e);
  const h = pixelToHex((p.x - cam.ox) / cam.zoom / S, (p.y - cam.oy) / cam.zoom / S, 1);
  return h.col < 0 || h.row < 0 || h.col >= map.cols || h.row >= map.rows ? null : h;
}
const cityAt = (col, row) => map.cities.find(c => c.col === col && c.row === row);
const heroName = id => HEROES[id]?.name ?? '—';
// la moneta della campagna
const cur = () => (app.theatre === 'crociata' ? 'bisanti' : 'fiorini');

canvas.addEventListener('mousemove', e => {
  const h = eventHex(e);
  app.hover = h;
  const tip = $('#map-tooltip');
  if (!h || pointers.size) { tip.hidden = true; return; }
  const i = h.row * map.cols + h.col, t = campaignTerrainInfo(map.terrain[i]);
  const c = cityAt(h.col, h.row), a = armyAt(h.col, h.row), me = selArmy();
  const reach = reachNow(), n = reach?.get(`${h.col},${h.row}`), tg = targets(reach);
  const parts = [];
  if (c && app.state) {
    const m = cityMaster(app.state, c.id), g = app.state.garrisons?.[c.id];
    parts.push(`<b>${c.name}</b> (${KIND[c.kind] ?? 'città'})`);
    parts.push(m.realm ? realmTag(m.realm) : m.hero ? `signoria di ${heroName(m.hero)}` : 'comune libero');
    if (g) parts.push(`🛡 guarnigione: ${g.men} uomini`);
    if (me) parts.push(STANCE_TEXT[c.col === me.col && c.row === me.row && cityStance(app.state, me, c) === 'assault' ? 'friendly' : cityStance(app.state, me, c)]);
    for (const e of cityEffects(c)) parts.push(`${e.icon ?? '•'} ${e.name}`);
  } else {
    parts.push(towerAt(h.col, h.row) ? `<b>Torre di guardia</b> · ${t.name.toLowerCase()}` : t.name);
    if (map.river[i]) parts.push(map.road[i] ? 'ponte' : 'fiume');
    if (map.road[i]) parts.push('strada');
  }
  if (a) parts.push(`⚑ <b>${a.sub ? `${a.leader}, luogotenente di ${heroName(a.hero)}` : heroName(a.hero)}</b>${a.hero === app.hero ? ' · clic per comandarlo' : ''}${a.human ? ` (${a.player})` : ' (computer)'} ${realmTag(armyRealm(a))}${a.status === 'routed' ? ' · in riordino' : a.status === 'battle' ? ' · in battaglia' : ''}`);
  const canHit = (a && tg.armies.has(a.hero)) || (c && !a && tg.cities.has(c.id));
  if (n && n.cost > 0) parts.push(`marcia: ${n.cost % 1 ? n.cost.toFixed(1) : n.cost} punti`);
  else if (canHit) parts.push(`<span style="color:#ff9c86">⚔ clic per ${a ? 'attaccare' : 'assaltare'}</span>`);
  tip.innerHTML = parts.join(' · ');
  const r = $('#mapwrap').getBoundingClientRect();
  tip.style.left = `${Math.min(e.clientX - r.left + 14, r.width - 260)}px`; tip.style.top = `${e.clientY - r.top + 14}px`; tip.hidden = false;
  canvas.classList.toggle('can-move', !!(n && n.cost > 0));
  canvas.classList.toggle('can-attack', !!canHit);
});
canvas.addEventListener('mouseleave', () => { app.hover = null; $('#map-tooltip').hidden = true; });

canvas.addEventListener('click', e => {
  if (dragged) { dragged = false; return; }
  const h = eventHex(e); if (!h || !app.state) return;
  $('#c-target').hidden = true; app.target = null;
  const reach = reachNow(), a = armyAt(h.col, h.row), tg = targets(reach);
  if (a && a.hero !== app.hero) { showTarget(a, e, tg.armies.has(a.hero)); return; }
  if (a && a.hero === app.hero && a.id !== selArmy()?.id) { app.sel = a.id; reachCache = { st: null, r: null }; targetsCache = { st: null }; renderSide(); sound.play('select'); return; }
  const c = cityAt(h.col, h.row), me = selArmy();
  const n = reach?.get(`${h.col},${h.row}`);
  if (c && !a && me && !(me.col === c.col && me.row === c.row) && !(n && n.cost > 0)) { showCity(c, e, tg.cities.has(c.id)); return; }
  if (n && n.cost > 0) march(h.col, h.row);
});

function march(col, row) {
  socket.emit('campaign:move', { col, row, army: selArmy()?.id }, res => {
    if (!res.ok) { toast(res.error); sound.play('error'); return; }
    sound.play(res.battle ? 'horn' : 'move');
  });
}

// scheda dell'esercito nemico cliccato, con il pulsante Attacca
function showTarget(a, e, canAttack) {
  const box = $('#c-target'), h = HEROES[a.hero];
  app.target = a.hero;
  const owned = Object.values(app.state.owners).filter(x => x === a.hero).length;
  const why = a.status === 'battle' ? 'È già impegnato in battaglia.' : a.status === 'routed' ? 'Si sta riordinando dopo una sconfitta.'
    : selArmy()?.status !== 'ready' ? 'Il tuo esercito non può muovere ora.'
    : !canAttack && selArmy() && !heroesHostileUI(selArmy(), a) ? 'Serve un potere amico del tuo signore: non puoi attaccarlo.'
    : !canAttack ? 'Troppo lontano per oggi: avvicinati.' : '';
  box.innerHTML = `<div class="c-hero"><div class="portrait">${heroArtSVG(a.hero, 'tg' + a.hero)}</div>
    <div><h4>${h.name}</h4>${a.general ? `<div class="sub">${h.epithet} · esercito di ${realmTag(a.general)}</div><div class="sub">Sconfiggerlo vale un ricco bottino e molta gloria.</div>` : `<div class="sub">${a.human ? `guidato da ${a.player}` : 'guidato dal computer'} · ${owned} ${owned === 1 ? 'signoria' : 'signorie'}</div>
    <div class="sub">${armyRealm(a) ? `al servizio di ${realmTag(armyRealm(a))}` : 'libero, senza condotta'} · ${a.title} (${a.glory} gloria)</div>`}
    <div class="sub">${a.men} uomini</div>
    <div class="sub">${a.wins} vittorie · ${a.losses} sconfitte</div></div></div>
    ${why ? `<div class="c-status">${why}</div>` : `<div class="c-status">Battaglia: <b>${SCENARIOS[scenarioPreview(a)]?.name ?? ''}</b></div>`}
    <div class="ct-btns">${canAttack ? '<button class="ct-attack" data-ct="attack">⚔ Attacca</button>' : ''}<button data-ct="close">Chiudi</button></div>`;
  const r = $('#mapwrap').getBoundingClientRect();
  box.style.left = `${Math.min(r.width - 250, e.clientX - r.left + 12)}px`; box.style.top = `${Math.min(r.height - 170, e.clientY - r.top + 12)}px`;
  box.hidden = false;
}
const scenarioPreview = a => battleScenarioFor(map, a.col, a.row);
function heroesHostileUI(me, o) {
  const ra = armyRealm(me), rb = armyRealm(o);
  return !(ra && rb && (ra === rb || relation(ra, rb, app.state.relations) === 'ally'));
}
// scheda di una città, castello o fortezza: padrone, guarnigione, assalto
function showCity(c, e, canAssault) {
  const box = $('#c-target'), me = selArmy(), st = app.state;
  const m = cityMaster(st, c.id), g = st.garrisons?.[c.id], stance = me ? cityStance(st, me, c) : null;
  app.target = { city: c.id };
  const R = m.realm ? REALMS[m.realm] : null;
  const why = !me ? '' : stance === 'forbidden' ? (m.hero ? 'Il suo signore serve un potere amico.' : `Il tuo signore non è in guerra con ${R.name}.`)
    : stance === 'friendly' || stance === 'own' ? 'Città amica: entra per arruolare e curare i feriti.'
    : g?.battle ? 'È già sotto assedio.'
    : !canAssault && (stance === 'assault' || stance === 'capture') ? (me.status !== 'ready' ? 'Il tuo esercito non può muovere ora.' : 'Troppo lontana per oggi: avvicinati.') : '';
  const prize = me && armyRealm(me) && m.realm && relation(armyRealm(me), m.realm, st.relations) === 'war'
    ? `<div class="sub">Se la prendi: premio di ${SERVICE.cityGold} ${cur()} e +${SERVICE.cityGlory} gloria dal tuo signore.</div>`
    : me && !armyRealm(me) && stance === 'assault' ? '<div class="sub">Se la prendi da libero diventa tua signoria (+40 gloria), ma quel potere ti sarà nemico.</div>' : '';
  box.innerHTML = `<div class="c-city-head" style="--rc:${masterColor(m)}"><div class="emb">${R ? R.emblem : m.hero ? '⚑' : '⛫'}</div>
    <div><h4>${c.name}</h4><div class="sub">${KIND[c.kind] ?? 'città'} · ${masterName(m)}${R ? ` (${R.ruler})` : ''}</div></div></div>
    ${g ? `<div class="sub">🛡 Guarnigione: <b>${g.men}</b> uomini in ${g.platoons} plotoni</div>` : ''}
    ${cityEffects(c).map(x => `<div class="sub">${x.icon ?? '•'} ${x.name}: ${x.text}</div>`).join('')}
    ${prize}
    ${why ? `<div class="c-status">${why}</div>` : canAssault ? `<div class="c-status">Battaglia: <b>${SCENARIOS[battleScenarioFor(map, c.col, c.row)]?.name ?? ''}</b></div>` : ''}
    <div class="ct-btns">${canAssault ? '<button class="ct-attack" data-ct="assault">⚔ Assalta</button>' : ''}<button data-ct="close">Chiudi</button></div>`;
  const r = $('#mapwrap').getBoundingClientRect();
  box.style.left = `${Math.min(r.width - 270, e.clientX - r.left + 12)}px`; box.style.top = `${Math.min(r.height - 220, e.clientY - r.top + 12)}px`;
  box.hidden = false;
}
$('#c-target').addEventListener('click', e => {
  const b = e.target.closest('[data-ct]'); if (!b) return;
  const foe = app.state.armies.find(x => x.hero === app.target);
  $('#c-target').hidden = true;
  if (b.dataset.ct === 'attack' && foe) march(foe.col, foe.row);
  if (b.dataset.ct === 'assault' && app.target?.city) { const c = map.cities.find(x => x.id === app.target.city); march(c.col, c.row); }
});

const endDay = () => socket.emit('campaign:endDay', {}, res => {
  if (!res.ok) { toast(res.error); return; }
  sound.play('endTurn');
  if (!res.next) toast('In attesa degli altri condottieri…');
});
$('#c-endday').onclick = endDay;
$('#c-endday-map').onclick = endDay;
$('#c-save').onclick = () => {
  const me = myArmy(), s = app.state;
  openSaveDialog(socket, token, { defaultName: `${me ? heroName(me.hero) : 'Campagna'} — ${s?.date ?? ''}`, toast });
};
$('#c-lobby').onclick = () => { location.href = '/'; };

// ------------------------------------------------------------------ disegno
const tokenImg = {};
function heroToken(id) {
  if (tokenImg[id]) return tokenImg[id].complete ? tokenImg[id] : null;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(heroArtSVG(id, 'tk' + id).replace('<svg ', '<svg width="300" height="240" '));
  tokenImg[id] = img; return null;
}
HERO_IDS.forEach(heroToken);

// posizione animata lungo il percorso dell'ultima marcia
function armyPos(a) {
  const an = app.anim.get(a.id ?? a.hero);
  if (an) {
    const k = (performance.now() - an.start) / an.dur;
    if (k < 1 && an.path.length > 1) {
      const f = k * (an.path.length - 1), i = Math.floor(f), t = f - i;
      const p = center(an.path[i].col, an.path[i].row, S), q = center(an.path[i + 1].col, an.path[i + 1].row, S);
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, moving: true };
    }
    app.anim.delete(a.id ?? a.hero);
  }
  return center(a.col, a.row, S);
}

function drawArmy(a, me, mine = me) {
  const p = armyPos(a), h = HEROES[a.hero], R = S * (a.sub ? 0.62 : 0.78);
  const img = heroToken(a.hero);
  ctx.save();
  if (a.status === 'routed') ctx.globalAlpha = 0.75;
  // stendardo
  ctx.strokeStyle = '#3a2a14'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(p.x + R * 0.7, p.y - R * 0.4); ctx.lineTo(p.x + R * 0.7, p.y - R * 1.9); ctx.stroke();
  ctx.fillStyle = h.palette.bg2; ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(p.x + R * 0.72, p.y - R * 1.88); ctx.lineTo(p.x + R * 1.75, p.y - R * 1.7); ctx.lineTo(p.x + R * 1.45, p.y - R * 1.5); ctx.lineTo(p.x + R * 1.75, p.y - R * 1.3); ctx.lineTo(p.x + R * 0.72, p.y - R * 1.15); ctx.closePath(); ctx.fill(); ctx.stroke();
  // ombra e medaglione
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 5, R * 1.02, R * 0.9, 0, 0, Math.PI * 2); ctx.fill();
  if (me) { ctx.strokeStyle = 'rgba(255,226,122,0.9)'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -performance.now() / 60; ctx.beginPath(); ctx.arc(p.x, p.y, R + 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  else if (mine) { ctx.strokeStyle = 'rgba(255,226,122,0.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, R + 4, 0, Math.PI * 2); ctx.stroke(); }
  ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.clip();
  if (img) { if (a.status === 'routed') ctx.filter = 'grayscale(.8)'; ctx.drawImage(img, 70, 38, 160, 160, p.x - R * 1.1, p.y - R * 1.1, R * 2.2, R * 2.2); ctx.filter = 'none'; }
  else { ctx.fillStyle = h.palette.bg2; ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#1a1008'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, R + 1.6, 0, Math.PI * 2); ctx.stroke();
  // nome sotto
  const label = a.sub ? `⚐ ${a.leader.split(' ')[0]}` : a.human ? a.player : a.general ? `${REALMS[a.general].emblem} ${h.name.split(' ').at(-1)} · ${a.men}` : h.name.split(' ').at(-1);
  ctx.font = `600 ${S * 0.42}px Cinzel, Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = a.human ? 'rgba(122,42,29,0.92)' : 'rgba(28,21,16,0.88)'; ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(p.x - tw / 2, p.y + R + 3, tw, S * 0.56, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f5e7bd'; ctx.fillText(label, p.x, p.y + R + 3 + S * 0.29);
  if (a.status === 'battle') { ctx.font = `${S * 0.9}px serif`; ctx.fillText('⚔', p.x, p.y - R - S * 0.35); }
  // ti dà la caccia (taglia, ordine del suo signore)
  else if (a.hunt && a.hunt.until >= app.state.day && myArmies().some(x => x.id === a.hunt.id)) {
    ctx.font = `${S * 0.7}px serif`; ctx.fillText('🎯', p.x - R * 0.9, p.y - R * 0.9);
  }
  if (a.status === 'routed') { ctx.font = `600 ${S * 0.34}px Georgia`; ctx.fillStyle = '#ffe08a'; ctx.fillText(`riordino ${a.routedDays}g`, p.x, p.y - R - S * 0.2); }
  ctx.restore();
}

// obiettivi degli incarichi del signore: anello dorato con il sigillo
function drawMissions() {
  const me = myArmy();
  for (const m of me?.missions ?? []) {
    const t = m.kind === 'army' ? app.state.armies.find(x => x.id === m.target) : map.cities.find(c => c.id === m.target);
    if (!t) continue;
    const p = m.kind === 'army' ? armyPos(t) : center(t.col, t.row, S);
    ctx.save();
    ctx.strokeStyle = m.kind === 'defend' ? 'rgba(120,200,255,0.95)' : 'rgba(255,205,80,0.95)'; ctx.lineWidth = 3;
    ctx.setLineDash([3, 5]); ctx.lineDashOffset = performance.now() / 80;
    ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.35, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = `${S * 0.75}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('📜', p.x + S * 1.15, p.y - S * 1.05);
    ctx.restore();
  }
}

function drawFlag(c, hero) {
  const p = center(c.col, c.row, S), h = HEROES[hero];
  const x = p.x - S * 0.55, y = p.y - S * 0.35;
  ctx.strokeStyle = '#2a1a08'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - S * 0.8); ctx.stroke();
  ctx.fillStyle = h.palette.bg2; ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, y - S * 0.8); ctx.lineTo(x - S * 0.5, y - S * 0.68); ctx.lineTo(x, y - S * 0.52); ctx.closePath(); ctx.fill(); ctx.stroke();
}
// scudo del potere che tiene la città (o del comune libero), con l'emblema
function drawShield(c, m) {
  const p = center(c.col, c.row, S), big = c.kind === 'city' ? c.size : 1;
  const w = S * (0.42 + big * 0.06), h = w * 1.18;
  const x = p.x + S * (c.kind === 'fortress' ? 0.75 : c.kind === 'castle' ? 0.62 : 0.5 + big * 0.14), y = p.y - S * (0.55 + big * 0.1);
  const R = m.realm ? REALMS[m.realm] : null;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h / 2); ctx.lineTo(x + w / 2, y - h / 2); ctx.lineTo(x + w / 2, y);
  ctx.quadraticCurveTo(x + w / 2, y + h * 0.35, x, y + h / 2); ctx.quadraticCurveTo(x - w / 2, y + h * 0.35, x - w / 2, y); ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = R ? R.color : '#cfc8b4'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#1e1408'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.font = `${w * 0.62}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = R ? R.ink : '#3a3020';
  ctx.fillText(R ? R.emblem : '⛫', x, y + h * 0.02);
  ctx.restore();
}
// cerchio d'assedio attorno a una città (sotto attacco) e simboli degli eventi
function drawCityMarks(c) {
  const p = center(c.col, c.row, S), st = app.state;
  if (st.garrisons?.[c.id]?.battle) { ctx.font = `${S * 0.8}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⚔', p.x, p.y - S * 1.1); }
  const ev = cityEffects(c);
  ev.forEach((e, k) => {
    const x = p.x - S * 0.7 + k * S * 0.55, y = p.y + S * 0.15;
    ctx.fillStyle = 'rgba(20,12,4,0.75)'; ctx.beginPath(); ctx.arc(x, y, S * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.font = `${S * 0.34}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e.icon ?? '•', x, y + 1);
  });
}

function realmLayer() {
  const sig = realmSignature(app.state);
  if (sig !== app.realmSig) { app.realmSig = sig; app.realmLayer = buildRealmLayer(map, app.state, S, TH.worldW, TH.worldH); }
  return app.realmLayer;
}

function loop() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0f0b07'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (app.terrain) {
    const k = cam.dpr * cam.zoom;
    ctx.setTransform(k, 0, 0, k, cam.dpr * cam.ox, cam.dpr * cam.oy);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(app.terrain, 0, 0, mapW, mapH);
    if (app.state) {
      if (app.showBorders) { const L = realmLayer(); ctx.drawImage(L.canvas, 0, 0, L.canvas.width / L.scale, L.canvas.height / L.scale); }
      for (const c of map.cities) {
        const m = cityMaster(app.state, c.id);
        if (m.hero) drawFlag(c, m.hero); else drawShield(c, m);
        drawCityMarks(c);
      }
      const reach = reachNow();
      if (reach) {
        const tg = targets(reach);
        ctx.fillStyle = 'rgba(255,245,200,0.16)'; ctx.strokeStyle = 'rgba(255,240,190,0.35)'; ctx.lineWidth = 1;
        for (const n of reach.values()) { if (!n.cost) continue; const p = center(n.col, n.row, S); hexPath(ctx, p.x, p.y, S * 0.94); ctx.fill(); ctx.stroke(); }
        // percorso verso l'esagono sotto il mouse
        const h = app.hover;
        let path = null, atk = false;
        if (h) {
          const foe = armyAt(h.col, h.row), c = cityAt(h.col, h.row);
          if (foe && tg.armies.has(foe.hero)) { path = approachPath(reach, foe); atk = true; }
          else if (c && !foe && tg.cities.has(c.id)) { path = approachPath(reach, c); atk = true; }
          else if (reach.get(`${h.col},${h.row}`)?.cost > 0) path = pathTo(reach, h.col, h.row);
        }
        if (path?.length > 1) {
          ctx.strokeStyle = atk ? 'rgba(255,90,60,0.95)' : 'rgba(255,226,122,0.95)'; ctx.lineWidth = 3.5; ctx.setLineDash([8, 6]); ctx.lineCap = 'round';
          ctx.beginPath(); path.forEach((n, i) => { const p = center(n.col, n.row, S); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.strokeStyle = 'rgba(255,64,64,0.9)'; ctx.lineWidth = 3;
        for (const o of app.state.armies) if (tg.armies.has(o.hero)) { const p = center(o.col, o.row, S); ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.08, 0, Math.PI * 2); ctx.stroke(); }
        ctx.setLineDash([5, 4]);
        for (const c of map.cities) if (tg.cities.has(c.id) && !armyAt(c.col, c.row)) { const p = center(c.col, c.row, S); ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.15, 0, Math.PI * 2); ctx.stroke(); }
        ctx.setLineDash([]);
      }
      if (app.hover) { const p = center(app.hover.col, app.hover.row, S); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5; hexPath(ctx, p.x, p.y, S * 0.97); ctx.stroke(); }
      drawMissions();
      const armies = [...app.state.armies].sort((a, b) => a.row - b.row);
      for (const a of armies) drawArmy(a, a.hero === app.hero && a.id === selArmy()?.id, a.hero === app.hero);
    }
  }
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------ pannello
const portrait = (id, cls = 'portrait') => `<div class="${cls}">${heroArtSVG(id, cls + id)}</div>`;
function renderSide() {
  const s = app.state, me = myArmy();
  const owned = id => Object.values(s.owners).filter(x => x === id).length;
  const T = s.threat ?? 1, tl = T >= 2.6 ? ['Guerra totale', 4] : T >= 2.1 ? ['Guerra aspra', 3] : T >= 1.5 ? ['La guerra si inasprisce', 2] : ['Prime schermaglie', 1];
  $('#c-plaque').innerHTML = `<div class="cp-title">${TH.name}</div><div class="cp-date">${s.date} · giorno ${s.day}</div>
    <div class="cp-threat" title="Col passare dei giorni gli eserciti dei regni e dei condottieri crescono e le guarnigioni si fanno più folte">${'⚔'.repeat(tl[1])}<span>${'⚔'.repeat(4 - tl[1])}</span> ${tl[0]}</div>
    <div class="cp-code">Codice per far entrare un amico: <b>${s.code}</b></div>`;
  if (me) {
    const h = HEROES[me.hero], sel = selArmy(), max = movePointsFor(me.hero);
    const st = sel.status === 'battle' ? `<div class="c-status battle">⚔ In battaglia ${s.battles[sel.battle]?.place ?? ''}. <a href="/?partita=${sel.battle}">Vai al campo</a></div>`
      : sel.status === 'routed' ? `<div class="c-status routed">Le genti si riordinano: ancora ${sel.routedDays} ${sel.routedDays === 1 ? 'giorno' : 'giorni'}.</div>`
      : me.done ? '<div class="c-status">Hai concluso la giornata: attendi gli altri condottieri.</div>'
      : sel.mp > 0 ? '<div class="c-status">Clic su un esagono illuminato per marciare, su un nemico o una città cerchiati di rosso per attaccare. Gli eserciti tuoi accanto allo scontro si uniscono alla battaglia.</div>'
      : '<div class="c-status">Marcia conclusa per oggi: premi <b>Fine giornata</b>.</div>';
    const mine = myArmies();
    const tabs = mine.length > 1 ? `<div class="c-armytabs">${mine.map(a => `<button data-sel="${a.id}" class="${a.id === sel.id ? 'on' : ''}" title="${a.men} uomini">
      ${a.sub ? '⚐' : '⚑'} ${a.sub ? a.leader.split(' ')[0] : 'Principale'} <small>${a.men}${a.status === 'battle' ? ' ⚔' : a.status === 'routed' ? ' ↺' : a.mp > 0 ? '' : ' ✓'}</small></button>`).join('')}</div>` : '';
    $('#c-me').innerHTML = `<h3>Il tuo esercito</h3><div class="c-hero">${portrait(me.hero)}<div><div class="name">${h.name}</div>
      <div class="sub">${h.company} · ${owned(me.hero)} ${owned(me.hero) === 1 ? 'signoria' : 'signorie'}</div><div class="sub">${me.wins} vittorie · ${me.losses} sconfitte</div></div></div>
      ${gloryHTML(me)}
      <div class="c-gold">💰 <b>${me.gold}</b> ${cur()} <span>+${me.income} al giorno${me.service ? ' (condotta' + (owned(me.hero) ? ' e signorie)' : ')') : owned(me.hero) ? ' dalle tue signorie' : ': senza condotta né città non entra nulla'}</span></div>
      ${payHTML(me, s)}
      ${tabs}
      ${sel.engines?.length ? `<div class="c-engines" title="Macchine d'assedio di questo esercito: nel prossimo assedio sono subito in campo">🛠 Macchine d'assedio${mine.length > 1 ? ` di ${armyLabel(sel)}` : ''}: ${sel.engines.map(e => ENGINES[e]?.name ?? e).join(', ')}</div>` : ''}
      <div class="c-mp"><small><span>Marcia di oggi${mine.length > 1 ? ` · ${armyLabel(sel)}` : ''}</span><span>${(+sel.mp.toFixed(1))} / ${max}</span></small><div class="bar"><i style="width:${100 * sel.mp / max}%"></i></div></div>${st}`;
    renderTroops(sel);
    renderService(me, s);
  } else $('#c-me').innerHTML = '<h3>Spettatore</h3><p class="muted">Tutti i condottieri sono già guidati da qualcuno.</p>';
  const gens = s.armies.filter(a => a.general);
  $('#c-armies').innerHTML = `<h3>Condottieri</h3>${s.armies.filter(a => !a.sub && !a.general).map(a => `<div class="c-army ${a.hero === app.hero ? 'me' : ''}" data-hero="${a.hero}">
    <div class="dot" style="border-color:${HEROES[a.hero].palette.accent}">${heroArtSVG(a.hero, 'dt' + a.hero)}</div>
    <div class="info"><b>${HEROES[a.hero].name}</b><span>${armyRealm(a) ? REALMS[armyRealm(a)].emblem + ' ' + REALMS[armyRealm(a)].short : 'libero'} · ${a.title}</span><span>${a.human ? a.player + (a.connected ? '' : ' (assente)') : 'computer'}${a.status === 'battle' ? ' · ⚔ in battaglia' : a.status === 'routed' ? ' · in riordino' : a.human && a.done ? ' · ha finito' : ''}</span></div>
    <div class="score"><b>${a.glory}</b> gloria · ${s.armies.filter(x => x.hero === a.hero).reduce((n, x) => n + x.men, 0)} uomini${a.armies > 1 ? ` in ${a.armies} eserciti` : ''}<br>💰 ${a.gold} · ${owned(a.hero)} sign. · ${a.wins}V ${a.losses}S</div></div>`).join('')}
    ${gens.length ? `<h4 class="c-gens-title">Eserciti dei regni</h4>${gens.map(a => { const R = REALMS[a.general], hunt = a.hunt && a.hunt.until >= s.day && myArmies().some(x => x.id === a.hunt.id);
      return `<div class="c-army c-gen" data-hero="${a.hero}" style="--rc:${R.color}">
      <div class="dot" style="border-color:${R.color}">${heroArtSVG(a.hero, 'dt' + a.hero)}</div>
      <div class="info"><b>${HEROES[a.hero].name}</b><span>${R.emblem} ${R.short}${a.status === 'battle' ? ' · ⚔ in battaglia' : a.status === 'routed' ? ' · in riordino' : ''}</span>${hunt ? '<span class="hunt">🎯 ti dà la caccia!</span>' : ''}</div>
      <div class="score"><b>${a.men}</b> uomini<br>${a.wins}V ${a.losses}S</div></div>`; }).join('')}` : ''}`;
  renderRealms(s, me);
  renderEffects(s);
  renderDecision(me);
  document.querySelector('[data-z="borders"]')?.classList.toggle('on', app.showBorders);
  $('#c-log').innerHTML = [...s.log].reverse().map(l => `<li class="${l.kind}">${l.text}</li>`).join('');
  const cannot = !me || me.done || me.status === 'battle';
  for (const b of [$('#c-endday'), $('#c-endday-map')]) {
    b.disabled = cannot;
    b.innerHTML = me?.done ? '⏳ In attesa degli altri…' : '☾ Fine giornata';
  }
  // quando la marcia di oggi è finita il pulsante sulla mappa lampeggia
  $('#c-endday-map').classList.toggle('ready', !!me && !cannot && me.mp <= 0);
}
// scelte del condottiero (e annuncio della conquista appena fatta)
const KIND_ART = { city: 'la città di', castle: 'il castello di', fortress: 'la fortezza di' };
function renderDecision(me) {
  const el = $('#c-decision'), d = me?.pending?.[0];
  if (!d) { el.hidden = true; el.dataset.id = ''; return; }
  if (el.dataset.id === d.id && !el.hidden) return;
  el.dataset.id = d.id;
  const q = me.lastConquest, conq = d.kind === 'sacco' && q?.city === d.params.city ? q : null;
  el.innerHTML = `${conq ? `<div class="cd-conquest"><div class="cd-big">🏰 Hai conquistato ${KIND_ART[conq.kind] ?? ''} ${conq.name}!</div>
      <div class="cd-prize"><span>💰 +${conq.gold} ${cur()} di bottino</span><span>🏆 +${conq.glory} onore</span>
      ${conq.lord ? `<span>${REALMS[conq.lord].emblem} premio di ${REALMS[conq.lord].short}: +${conq.lordGold} ${cur()}, +${conq.lordGlory} gloria</span>` : '<span>⚑ ora è una tua signoria: rende ogni giorno</span>'}</div></div>` : ''}
    <div class="cd-head"><span class="cd-ic">${d.icon ?? '❓'}</span><div><b>${d.title}</b>${me.pending.length > 1 ? `<small>1 di ${me.pending.length} decisioni</small>` : ''}</div></div>
    <p>${d.text}</p>
    <div class="cd-opts">${d.options.map(o => `<button data-opt="${o.id}"><b>${o.label}</b><small>${o.hint ?? ''}</small></button>`).join('')}</div>
    <small class="cd-note">Se non scegli entro fine giornata vale «${d.options.at(-1).label}».</small>`;
  el.hidden = false;
  if (conq) sound.play('victory');
}
$('#c-decision').addEventListener('click', e => {
  const b = e.target.closest('[data-opt]'); if (!b) return;
  const id = $('#c-decision').dataset.id;
  $('#c-decision').hidden = true;
  socket.emit('campaign:choose', { id, option: b.dataset.opt }, res => {
    if (!res.ok) { toast(res.error); sound.play('error'); return; }
    sound.play('select'); toast(res.text);
  });
});

// sezioni del pannello destro comprimibili (clic sul titolo); lo stato resta salvato
const collapsed = new Set(JSON.parse(localStorage.getItem('bs-collapsed') || '[]'));
for (const id of collapsed) document.getElementById(id)?.classList.add('collapsed');
$('#c-side-scroll').addEventListener('click', e => {
  const h = e.target.closest('.panel > h3');
  if (!h || e.target.closest('button')) return;
  const p = h.parentElement;
  p.classList.toggle('collapsed');
  if (p.classList.contains('collapsed')) collapsed.add(p.id); else collapsed.delete(p.id);
  localStorage.setItem('bs-collapsed', JSON.stringify([...collapsed]));
});

// gloria e titolo, con la soglia del prossimo
function gloryHTML(me) {
  const next = GLORY_TITLES.find(([k]) => k > me.glory);
  const prev = [...GLORY_TITLES].reverse().find(([k]) => k <= me.glory);
  const pct = next ? 100 * (me.glory - prev[0]) / (next[0] - prev[0]) : 100;
  return `<div class="c-glory" title="La gloria si guadagna vincendo battaglie, prendendo città e servendo con onore. Rompere una condotta la fa perdere.">
    <div><span>🏆 <b>${me.glory}</b> gloria · <i>${me.title}</i></span>${next ? `<small>${next[1]} a ${next[0]}</small>` : ''}</div>
    <div class="bar"><i style="width:${pct}%"></i></div></div>`;
}

// condotta: al servizio di chi, paga, giorni; oppure le offerte dei poteri in guerra
// incarichi del signore in corso
function missionsHTML(me, s) {
  const list = me.missions ?? [];
  if (!list.length) return '';
  const nameOf = m => m.name;
  return `<div class="c-missions"><b>📜 Incarichi</b>${list.map(m => { const left = m.until - s.day;
    return `<div class="c-mission ${m.kind}"><span>${m.kind === 'defend' ? '🛡' : m.kind === 'army' ? '⚔' : '🏰'} ${nameOf(m)[0].toUpperCase() + nameOf(m).slice(1)}</span>
    <small>${m.kind === 'defend' ? (left > 0 ? `resisti ancora ${left} ${left === 1 ? 'giorno' : 'giorni'}` : 'ultimo giorno') : left > 0 ? `entro ${left} ${left === 1 ? 'giorno' : 'giorni'}` : '<b>ultimo giorno!</b>'} · premio ${m.gold} ${cur()} e +${m.glory} gloria · se fallisci −${m.penalty} gloria</small></div>`; }).join('')}</div>`;
}
function renderService(me, s) {
  const el = $('#c-service');
  if (me.service) {
    const R = REALMS[me.service.realm], left = me.service.until - s.day + 1;
    const foes = REALM_IDS.filter(r => relation(me.service.realm, r, s.relations) === 'war').map(r => realmTag(r)).join(' ');
    el.innerHTML = `<h3>Condotta</h3><div class="c-realm-card" style="--rc:${R.color};--ri:${R.ink}"><div class="emb">${R.emblem}</div>
      <div><b>Al servizio di ${R.name}</b><small>${R.ruler}</small></div></div>
      <div class="c-svc-row">💰 <b>${me.service.pay}</b> ${cur()} al giorno · 🏆 +${SERVICE.gloryPerDay} gloria al giorno</div>
      <div class="c-svc-row">⏳ ${left > 1 ? `ancora <b>${left}</b> giorni` : '<b>ultimo giorno</b>'} · a fine condotta +${SERVICE.endGlory} gloria</div>
      <div class="c-svc-row">⚔ Nemici: ${foes || 'nessuno'}</div>
      ${missionsHTML(me, s)}
      <div class="c-svc-row small">Ogni nemico sconfitto: +${SERVICE.victoryGold} ${cur()} e +${SERVICE.victoryGlory} gloria. Ogni città presa per ${R.short}: +${SERVICE.cityGold} ${cur()} e +${SERVICE.cityGlory} gloria. Puoi entrare e arruolare nelle città di ${R.short} e dei suoi alleati.</div>
      <button class="c-quit" data-quit="${app.quitArmed ? 'go' : 'arm'}">${app.quitArmed ? 'Conferma: rompi la condotta' : 'Rompi la condotta'}</button>
      ${app.quitArmed ? `<small class="warn">Perderai ${-SERVICE.betrayalGlory} gloria e ${R.short} non ti assolderà per ${SERVICE.banDays} giorni.</small>` : ''}`;
    return;
  }
  const offers = me.offers ?? [];
  el.innerHTML = `<h3>Condotta</h3><p class="c-free">Sei un <b>${TH.id === 'crociata' ? 'principe senza signore' : 'cavaliere di ventura libero'}</b>: puoi assaltare chiunque, ma solo le città che prendi diventano tue e nessuno ti paga. Al servizio di un potere ricevi oro ogni giorno e gloria, e puoi arruolare nelle sue città.</p>
    ${offers.length ? `<div class="c-offers">${offers.map(o => { const R = REALMS[o.realm]; return `<div class="c-offer" style="--rc:${R.color};--ri:${R.ink}">
      <div class="emb">${R.emblem}</div><div class="txt"><b>${R.name}</b><small>${o.pay} ${cur()}/giorno × ${o.days} giorni · caparra ${o.advance} · +${o.glory} gloria/giorno</small>
      <small>Nemici: ${REALM_IDS.filter(r => relation(o.realm, r, s.relations) === 'war').map(r => REALMS[r].short).join(', ')}</small></div>
      <button data-sign="${o.realm}" ${me.status === 'battle' ? 'disabled' : ''}>Firma</button></div>`; }).join('')}</div>`
      : '<p class="muted">Nessun potere ti offre una condotta in questo momento.</p>'}`;
}
$('#c-service').addEventListener('click', e => {
  const sg = e.target.closest('[data-sign]'), q = e.target.closest('[data-quit]');
  if (sg) socket.emit('campaign:sign', { realm: sg.dataset.sign }, res => {
    if (!res.ok) { toast(res.error); sound.play('error'); return; }
    sound.play('horn'); toast(`Condotta firmata con ${REALMS[sg.dataset.sign].name}: caparra di ${res.advance} ${cur()}`);
  });
  if (q) {
    if (q.dataset.quit === 'arm') { app.quitArmed = true; renderSide(); clearTimeout(app.quitT); app.quitT = setTimeout(() => { app.quitArmed = false; renderSide(); }, 6000); return; }
    app.quitArmed = false;
    socket.emit('campaign:quit', {}, res => { if (!res.ok) { toast(res.error); sound.play('error'); } else toast('Hai rotto la condotta: ora sei libero.'); });
  }
});

// i regni d'Italia: colori, signori, città, guerre e alleanze
function renderRealms(s, me) {
  const mine = me && armyRealm(me);
  const counts = {};
  for (const c of map.cities) { const m = cityMaster(s, c.id); const k = m.realm ?? (m.hero ? 'h' : 'free'); counts[k] = (counts[k] ?? 0) + 1; }
  const rel = r => !mine ? '' : r === mine ? '<em class="self">il tuo signore</em>' : relation(mine, r, s.relations) === 'war' ? '<em class="war">nemico</em>' : relation(mine, r, s.relations) === 'ally' ? '<em class="ally">alleato</em>' : '<em>in pace</em>';
  $('#c-realms').innerHTML = `<h3>${TH.realmsTitle} <button class="c-mini" data-borders>${app.showBorders ? 'Nascondi confini' : 'Mostra confini'}</button></h3>
    ${REALM_IDS.filter(r => counts[r]).map(r => { const R = REALMS[r];
      const wars = REALM_IDS.filter(x => relation(r, x, s.relations) === 'war').map(x => REALMS[x].short);
      const allies = REALM_IDS.filter(x => relation(r, x, s.relations) === 'ally').map(x => REALMS[x].short);
      return `<div class="c-realm" data-realm="${r}" title="${R.note}"><span class="sw" style="--rc:${R.color};--ri:${R.ink}">${R.emblem}</span>
        <div class="txt"><b>${R.name}</b> ${rel(r)}<small>${R.ruler} · ${counts[r]} ${counts[r] === 1 ? 'luogo' : 'luoghi'}</small>
        <small>${wars.length ? `⚔ ${wars.join(', ')}` : 'in pace con tutti'}${allies.length ? ` · 🤝 ${allies.join(', ')}` : ''}</small></div></div>`; }).join('')}
    ${counts.free ? `<div class="c-realm"><span class="sw" style="--rc:#cfc8b4;--ri:#3a3020">⛫</span><div class="txt"><b>Comuni liberi</b><small>${counts.free} ${counts.free === 1 ? 'città' : 'città'} senza signore</small></div></div>` : ''}
    ${counts.h ? `<div class="c-realm"><span class="sw" style="--rc:#3a2a14;--ri:#f7e08a">⚑</span><div class="txt"><b>Signorie dei condottieri</b><small>${counts.h} ${counts.h === 1 ? 'luogo' : 'luoghi'}</small></div></div>` : ''}`;
}
$('#c-realms').addEventListener('click', e => {
  if (e.target.closest('[data-borders]')) { app.showBorders = !app.showBorders; localStorage.setItem('bs-borders', app.showBorders ? '1' : '0'); renderSide(); return; }
  const r = e.target.closest('[data-realm]'); if (!r) return;
  const c = map.cities.filter(x => cityMaster(app.state, x.id).realm === r.dataset.realm).sort((a, b) => (b.kind === 'city' ? b.size : 0) - (a.kind === 'city' ? a.size : 0))[0];
  if (c) centerOn(c.col, c.row, Math.max(cam.zoom, 0.8));
});

// eventi in corso
function renderEffects(s) {
  const list = (s.effects ?? []).filter(e => e.until >= s.day);
  const el = $('#c-effects');
  el.hidden = !list.length;
  el.innerHTML = `<h3>Eventi in corso</h3>${list.map(e => `<div class="c-effect"><span class="ic">${e.icon ?? '•'}</span><div><b>${e.name}</b>
    <small>${e.text ?? ''} ${e.until - s.day + 1 > 1 ? `(ancora ${e.until - s.day + 1} giorni)` : '(fino a stasera)'}</small></div></div>`).join('')}`;
}

// giorno di paga: conto alla rovescia e avviso se l'oro non basterà
function payHTML(me, s) {
  const n = s.payIn, when = n === 0 ? 'stasera, a fine giornata' : n === 1 ? 'domani sera' : `fra ${n} giorni`;
  const wage = me.totalWage ?? me.wage;
  const expected = me.gold + me.income * n, short = wage - expected;
  const perMan = Math.max(1, Math.round(wage / Math.max(1, myArmies().reduce((m, a) => m + a.units.reduce((k, u) => k + (u.type === 'comandante' ? 0 : u.men.length), 0), 0))));
  return `<div class="c-pay ${short > 0 ? 'warn' : ''}" title="Una volta al mese (ogni ${ECONOMY.payEvery} giorni) i soldati pretendono il soldo: chi non viene pagato se ne va.">
    <span>⚖ Paga delle truppe <b>${when}</b>: ${wage} ${cur()}${myArmies().length > 1 ? ` (tutti i tuoi ${myArmies().length} eserciti)` : ''}</span>
    ${short > 0 ? `<small>Mancano ${short} ${cur()}: circa ${Math.ceil(short / perMan)} soldati se ne andranno! Conquista città o fermati con meno truppe.</small>` : ''}</div>`;
}

// truppe dell'esercito: forza, feriti, reintegro e nuovi plotoni (solo in una propria città)
function renderTroops(a) {
  const me = myArmy(), gold = me.gold; // l'oro è del capitano
  const here = cityAt(a.col, a.row), stance = here && cityStance(app.state, a, here);
  const camp = here && here.id === a.home && !me.service && !app.state.owners[here.id] && app.state.day <= 7;
  const plague = here && cityEffects(here).some(e => e.type === 'norecruit');
  const city = here && (stance === 'own' || stance === 'friendly' || camp) && !plague ? here : null;
  const canBuy = city && a.status !== 'battle';
  const men = a.men ?? a.units.reduce((n, u) => n + u.men.length, 0), room = ECONOMY.maxMen - men;
  const hpHero = a.sub ? 'luogotenente' : a.hero;
  const splitting = app.splitting === a.id;
  const rows = a.units.map(u => {
    const info = typeInfo(u.type), full = fullMen(u.type), m = maxHp(u.type, hpHero);
    const hurt = u.men.filter(h => h < m).length, miss = full - u.men.length, n = Math.min(miss, room), cost = n * ECONOMY.manCost[u.type];
    const name = u.type === 'comandante' ? (a.sub ? `${a.leader} e scorta` : `${HEROES[a.hero].name.split(' ').at(-1)} e scorta`) : typeName(u.type);
    const pick = splitting && u.type !== 'comandante' ? `<input type="checkbox" data-pick="${u.id}" ${app.picked?.has(u.id) ? 'checked' : ''}>` : '';
    return `<div class="c-unit">${pick}<span class="ic">${info.icon}</span><div class="nm"><b>${name}</b>
      <span>${u.men.length}/${full} uomini${hurt ? ` · <span class="c-hurt">${hurt} feriti</span>` : ''}</span>
      <div class="bar"><i style="width:${100 * u.men.length / full}%"></i><em style="width:${100 * hurt / full}%"></em></div></div>
      ${miss && !splitting ? `<button data-refill="${u.id}" ${canBuy && n > 0 && cost <= gold ? '' : 'disabled'} title="Reintegra ${n} uomini">+${n} · ${cost}💰</button>` : ''}</div>`;
  }).join('');
  // nuovo esercito: in una città amica si affidano alcuni plotoni a un luogotenente
  const mineAll = myArmies();
  const canSplit = city && stance !== null && (stance === 'own' || stance === 'friendly') && a.status === 'ready' && a.units.filter(u => u.type !== 'comandante').length > 1;
  const pickedMen = a.units.filter(u => app.picked?.has(u.id)).reduce((n, u) => n + u.men.length, 0);
  const split = splitting ? `<div class="c-split"><b>Nuovo esercito</b><small>Spunta i plotoni da affidare al luogotenente (${app.picked?.size ?? 0} plotoni, ${pickedMen} uomini). Costo: ${ECONOMY.lieutenantFee} ${cur()}; paga, onore e infamia restano tuoi.</small>
      <div class="sm-btns"><button class="primary" data-split="go" ${app.picked?.size ? '' : 'disabled'}>⚐ Affida al luogotenente</button><button data-split="cancel">Annulla</button></div></div>`
    : canSplit ? `<button class="c-newarmy" data-split="start" title="Il nuovo esercito marcia e combatte da solo; si possono riunire più tardi">⚐ Forma un secondo esercito (luogotenente, ${ECONOMY.lieutenantFee}💰)</button>` : '';
  // riunire: un altro tuo esercito accanto
  const near = mineAll.filter(o => o.id !== a.id && o.status === 'ready' && a.status === 'ready' && distance(o, a) <= 1);
  const merge = near.map(o => `<button class="c-newarmy" data-merge="${o.id}">⇄ Riunisci con ${armyLabel(o)}</button>`).join('');
  const shop = canBuy && !splitting ? `<div class="c-shop"><small>Assolda un nuovo plotone a ${city.name} (${men}/${ECONOMY.maxMen} uomini):</small>
      <div class="c-shop-grid">${RECRUITABLE.map(t => `<button data-raise="${t}" ${newPlatoonCost(t) <= gold && fullMen(t) <= room ? '' : 'disabled'} title="${typeName(t)}: ${fullMen(t)} uomini">
        ${typeInfo(t).icon} ${typeInfo(t).name.replace('Fanteria pesante — ', '')}<b>${newPlatoonCost(t)}💰</b></button>`).join('')}</div></div>`
    : splitting ? '' : (() => {
      const mine = map.cities.filter(c => { const k = cityStance(app.state, a, c); return k === 'own' || k === 'friendly'; }).sort((x, y) => distance(x, a) - distance(y, a));
      const nearC = mine[0];
      return `<div class="c-shop-note">${plague ? `<b>A ${here.name} c'è la pestilenza</b>: non si arruola nessuno.` : '<b>Per arruolare</b> (o formare un secondo esercito) porta l\'esercito in una tua signoria o in una città del tuo signore o dei suoi alleati.'}
        ${nearC ? `<button data-goto="${nearC.id}">⚑ La più vicina: ${nearC.name}</button>` : me.service ? '' : 'Da libero arruoli solo nelle città che conquisti: oppure firma una condotta.'}
        <small>I feriti guariscono in 3 giorni (2 fermi in una città amica).</small></div>`;
    })();
  $('#c-troops').innerHTML = `<h3>Truppe e arruolamento · ${mineAll.length > 1 ? `${armyLabel(a)} · ` : ''}${men}/${ECONOMY.maxMen} uomini</h3>${rows}${split}${merge}${shop}`;
}
$('#c-troops').addEventListener('click', e => {
  const pk = e.target.closest('[data-pick]');
  if (pk) { app.picked ??= new Set(); pk.checked ? app.picked.add(pk.dataset.pick) : app.picked.delete(pk.dataset.pick); renderSide(); return; }
  const sp = e.target.closest('[data-split]');
  if (sp) {
    if (sp.dataset.split === 'start') { app.splitting = selArmy().id; app.picked = new Set(); renderSide(); return; }
    if (sp.dataset.split === 'cancel') { app.splitting = null; renderSide(); return; }
    socket.emit('campaign:split', { unitIds: [...app.picked], army: selArmy().id }, res => {
      if (!res.ok) { toast(res.error); sound.play('error'); return; }
      app.splitting = null; app.sel = res.army; renderSide(); sound.play('horn'); toast('Il luogotenente prende il comando del nuovo esercito');
    });
    return;
  }
  const mg = e.target.closest('[data-merge]');
  if (mg) {
    socket.emit('campaign:merge', { from: mg.dataset.merge, into: selArmy().id }, res => {
      if (!res.ok) { toast(res.error); sound.play('error'); return; }
      app.sel = res.army; renderSide(); sound.play('select'); toast('Gli eserciti si sono riuniti');
    });
    return;
  }
  const go = e.target.closest('[data-goto]');
  if (go) { const c = map.cities.find(x => x.id === go.dataset.goto); centerOn(c.col, c.row, Math.max(cam.zoom, 1.1)); return; }
  const r = e.target.closest('[data-refill]'), n = e.target.closest('[data-raise]');
  if (!r && !n) return;
  socket.emit(r ? 'campaign:recruit' : 'campaign:raise', r ? { unitId: r.dataset.refill, army: selArmy().id } : { type: n.dataset.raise, army: selArmy().id }, res => {
    if (!res.ok) { toast(res.error); sound.play('error'); return; }
    sound.play('select'); toast(`Pagati ${res.cost} ${cur()}`);
  });
});
$('#c-me').addEventListener('click', e => {
  const b = e.target.closest('[data-sel]'); if (!b) return;
  app.sel = b.dataset.sel; app.splitting = null;
  const a = selArmy(); if (a) centerOn(a.col, a.row, Math.max(cam.zoom, 1));
  renderSide();
});
$('#c-armies').addEventListener('click', e => {
  const r = e.target.closest('[data-hero]'); if (!r) return;
  const a = app.state.armies.find(x => x.hero === r.dataset.hero);
  if (a) centerOn(a.col, a.row, Math.max(cam.zoom, 1));
});

// ------------------------------------------------------------------ battaglia: si passa alla mappa tattica
function checkBattle() {
  const me = myArmies().find(a => a.status === 'battle' && a.battle && app.battleShown !== a.battle && !app.state.battles[a.battle]?.over);
  if (!me) return;
  app.battleShown = me.battle;
  const b = app.state.battles[me.battle];
  const foe = b.attacker === me.hero ? b.defender : b.attacker;
  const garrison = b.garrison ? map.cities.find(c => c.id === b.garrison) : null;
  const box = $('#c-battle .cb-box');
  let n = 5;
  box.innerHTML = `<h2>⚔ Battaglia!</h2><div class="cb-place">${garrison ? `Assalto a ${garrison.name}: ti affronta la guarnigione` : b.attacker === me.hero ? `Attacchi ${heroName(foe)}` : `${heroName(foe)} ti attacca`} ${garrison ? '' : b.place} · ${SCENARIOS[b.scenario]?.name ?? ''}</div>
    <div class="cb-vs">${portrait(b.attacker)}<span class="sw">⚔</span>${portrait(b.defender)}</div>
    ${(b.allies?.attacker?.length || b.allies?.defender?.length) ? `<div class="cb-place">Si uniscono allo scontro: ${[...(b.allies.attacker ?? []), ...(b.allies.defender ?? [])].map(id => { const x = app.state.armies.find(y => y.id === id); return x ? armyLabel(x) : id; }).join(', ')}</div>` : ''}
    <div class="cb-names"><span>${heroName(b.attacker)}</span><span>${garrison ? `Guarnigione di ${garrison.name}` : heroName(b.defender)}</span></div>
    <button class="primary cb-go">Al campo di battaglia</button><div class="cb-count">Gli eserciti si schierano… <span>${n}</span></div>`;
  $('#c-battle').hidden = false;
  sound.play('horn');
  const go = () => { location.href = `/?partita=${me.battle}`; };
  box.querySelector('.cb-go').onclick = go;
  const t = setInterval(() => { n--; box.querySelector('.cb-count span').textContent = n; if (n <= 0) { clearInterval(t); go(); } }, 1000);
}

// ------------------------------------------------------------------ rete
socket.on('campaign', s => {
  initMap(s.theatre);
  const prev = app.state;
  app.state = s;
  for (const a of s.armies) {
    const old = prev?.armies.find(x => x.id === a.id);
    if (old && (old.col !== a.col || old.row !== a.row) && a.lastPath?.length > 1) app.anim.set(a.id, { path: a.lastPath, start: performance.now(), dur: 250 * a.lastPath.length });
  }
  if (prev && s.day !== prev.day) dayBanner(prev, s);
  renderSide();
  checkBattle();
  // tutorial della campagna: parte da solo il primo giorno e riprende da dove si era rimasti
  if (!app.tour && myArmy() && localStorage.getItem(TOUR_KEY) !== 'fatto' && (s.day === 1 || localStorage.getItem(TOUR_KEY))) tourCampaign(+localStorage.getItem(TOUR_KEY) || 0);
});
function tourCampaign(startAt = 0) {
  app.tour = startCampaignTour({ app, cam, S, map: () => map, me: myArmy, sel: selArmy, centerOn, cur, startAt,
    onStep: i => localStorage.setItem(TOUR_KEY, i), onEnd: () => localStorage.setItem(TOUR_KEY, 'fatto') });
}
initHelp({ page: 'campaign', replay: () => { if (myArmy()) tourCampaign(); } });

// annuncio del nuovo giorno: cosa è successo nella notte (marce del computer, paga)
function dayBanner(prev, s) {
  const seen = new Set(prev.log.map(l => l.t + l.text));
  const fresh = s.log.filter(l => !seen.has(l.t + l.text) && l.kind !== 'day');
  const news = [...fresh.filter(l => l.kind === 'event'), ...fresh.filter(l => l.kind !== 'event').slice(-3)].slice(0, 5);
  const el = $('#c-banner');
  el.innerHTML = `<div class="cbn-date">${s.date}</div><div class="cbn-day">Giorno ${s.day} · tocca a te</div>
    ${news.length ? `<ul>${news.map(l => `<li class="${l.kind}">${l.text}</li>`).join('')}</ul>` : ''}`;
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(dayBanner.h); dayBanner.h = setTimeout(() => (el.hidden = true), news.some(l => l.kind === 'event') ? 9000 : news.length ? 5000 : 2600);
  sound.play('yourTurn');
}
$('#c-banner')?.addEventListener('click', () => ($('#c-banner').hidden = true));

function enter() {
  const name = localStorage.getItem('bs-name') || '';
  const hero = localStorage.getItem('bs-hero') || HERO_IDS[0];
  const params = new URLSearchParams(location.search);
  const code = params.get('campagna') || localStorage.getItem('bs-campaign');
  const theatre = params.get('teatro') || 'italia';
  const done = res => {
    if (!res.ok) {
      if (params.get('campagna')) toast(res.error);
      localStorage.removeItem('bs-campaign');
      return socket.emit('campaign:create', { name, token, hero, theatre }, done);
    }
    initMap(res.theatre);
    app.hero = res.hero;
    localStorage.setItem('bs-campaign', res.code);
    history.replaceState(null, '', `?campagna=${res.code}`);
    if (res.hero !== 'spectator' && res.hero !== hero) setTimeout(() => toast(`${heroName(hero)} è già guidato da un altro giocatore: guiderai ${heroName(res.hero)}.`), 400);
    if (!app.centered) {
      app.centered = true;
      const wait = () => { const me = myArmy(); if (me) centerOn(me.col, me.row, 1.1); else if (!app.state) setTimeout(wait, 50); };
      wait();
    }
  };
  if (code && params.get('nuova') !== '1') socket.emit('campaign:join', { code, name, token, hero }, done);
  else { initMap(theatre); socket.emit('campaign:create', { name, token, hero, theatre }, done); }
}
socket.on('connect', enter);

// mappa: dalla cache del browser se c'è, altrimenti si disegna (calcolo in parallelo) e si salva
function initMap(theatre) {
  if (map) return;
  TH = theatreOf(theatre); app.theatre = TH.id;
  map = generateCampaignMap(TH.id);
  mapW = TH.worldW * S; mapH = TH.worldH * S;
  document.title = `${GAME_TITLE} — ${TH.name}`;
  document.body.dataset.theatre = TH.id;
  $('#c-loading b').textContent = TH.loading[0]; $('#c-loading span').textContent = TH.loading[1];
  resizeCanvas(); fit();
  const key = `${TH.cacheKey}-v${TH.mapVersion}-${CHEX}`;
  (async () => {
    const t0 = performance.now();
    let img = await loadMap(key), from = 'cache';
    if (!img) {
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30))); // lascia comparire la schermata d'attesa
      img = await renderCampaign(map); from = 'disegno';
      setTimeout(() => saveMap(key, img), 500);
    }
    app.terrain = img; app.mapLoad = { from, ms: Math.round(performance.now() - t0) };
    console.log(`[mappa] ${TH.id} pronta da ${from} in ${app.mapLoad.ms} ms`);
    $('#c-loading').hidden = true;
  })();
}
requestAnimationFrame(loop);
