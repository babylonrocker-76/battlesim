import { pixelToHex, mapPixelSize, distance } from '/shared/hex.js';
import { SCENARIOS } from '/shared/scenarios.js';
import { typeInfo, typeName, unitInfo } from '/shared/troops.js';
import { HEROES, HERO_IDS } from '/shared/heroes.js';
import { heroCardHTML, enableTilt } from './heroCard.js';
import { troopCardHTML } from './troopCard.js';
import { TERRAIN, terrainInfo } from '/shared/terrain.js';
import { SPECIAL_CARDS } from '/shared/specialCards.js';
import { DEPLOYMENTS } from '/shared/deployments.js';
import { TACTICS } from '/shared/tactics.js';
import { reachable, attackTargets, movePoints, attackRange } from '/shared/rules.js';
import { renderTerrain, drawFrame, HEX, SCALE } from './mapRenderer.js';
import { renderCardbar } from './cards.js';
import { battleReportHTML, battleSummaryHTML } from './battleReport.js';

const $ = s => document.querySelector(s);
const socket = io();
const SIDE_NAME = { red: 'Rosso', blue: 'Blu', spectator: 'Spettatore' };

// crypto.randomUUID esiste solo in contesti sicuri (https o localhost): aprendo il
// gioco da http://IP:5000 non è disponibile, quindi usiamo getRandomValues.
function newToken() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.random() * 256;
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}
let token = localStorage.getItem('bs-token');
if (!token) { token = newToken(); localStorage.setItem('bs-token', token); }

const app = {
  map: null, terrain: null, state: null, side: null,
  sel: { unitId: null, cardUid: null }, hover: null, effects: [], lastCombat: null,
};

// ------------------------------------------------------------------ lobby
let chosenScenario = 'citta_murata';
let chosenHero = localStorage.getItem('bs-hero') || HERO_IDS[0];
function renderHeroPicker() {
  if (!HEROES[chosenHero]) chosenHero = HERO_IDS[0];
  $('#hero-picker').innerHTML = HERO_IDS.map(id => heroCardHTML(id, { selectable: true, selected: id === chosenHero })).join('');
  document.querySelectorAll('.hero-chosen').forEach(el => (el.textContent = HEROES[chosenHero].name));
}
renderHeroPicker();
enableTilt();
$('#hero-picker').addEventListener('click', e => {
  const c = e.target.closest('[data-hero]'); if (!c) return;
  chosenHero = c.dataset.hero; localStorage.setItem('bs-hero', chosenHero); renderHeroPicker();
});
$('#player-name').value = localStorage.getItem('bs-name') || '';
function renderScenarios() {
  $('#scenario-list').innerHTML = Object.entries(SCENARIOS).map(([id, s]) =>
    `<div class="scenario ${id === chosenScenario ? 'sel' : ''}" data-id="${id}"><b>${s.name}</b>${s.description}</div>`).join('');
}
renderScenarios();
$('#scenario-list').addEventListener('click', e => {
  const el = e.target.closest('.scenario'); if (!el) return;
  chosenScenario = el.dataset.id; renderScenarios();
});
const playerName = () => { const n = $('#player-name').value.trim(); localStorage.setItem('bs-name', n); return n; };
function onEntered(res) {
  if (!res.ok) { $('#lobby-error').textContent = res.error; history.replaceState(null, '', '/'); return; }
  if (res.hero && res.hero !== chosenHero && res.side !== 'spectator')
    setTimeout(() => toast(`${HEROES[chosenHero].name} è già dell'avversario: guiderai ${HEROES[res.hero].name}.`), 300);
  app.side = res.side; app.map = res.map; app.terrain = renderTerrain(res.map);
  const { w, h } = mapPixelSize(res.map.cols, res.map.rows, HEX);
  mapW = w; mapH = h;
  $('#lobby').hidden = true;
  fitCanvas('cover');
  history.replaceState(null, '', `?partita=${res.code}`);
}
$('#btn-create').onclick = () => socket.emit('game:create', { name: playerName(), scenario: chosenScenario, token, hero: chosenHero }, onEntered);
const join = code => socket.emit('game:join', { code, name: playerName(), token, hero: chosenHero }, onEntered);
$('#btn-join').onclick = () => join($('#join-code').value.trim());
$('#open-games').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (b) join(b.dataset.code); });
function renderLobby(list) {
  const hn = id => id ? ` <i class="muted">(${HEROES[id].name})</i>` : '';
  $('#open-games').innerHTML = list.length ? list.map(g => `<li><span><b>${g.scenarioName}</b> · ${g.players.red ?? '—'}${hn(g.heroes.red)} vs ${g.players.blue ?? '—'}${hn(g.heroes.blue)}
    <span class="muted">(${g.phase === 'waiting' ? 'in attesa' : 'in corso'})</span></span>
    <button data-code="${g.code}">${g.phase === 'waiting' ? 'Entra' : 'Guarda'}</button></li>`).join('') : '<li class="muted">Nessuna partita aperta.</li>';
}
socket.on('connect', () => {
  socket.emit('lobby:list', renderLobby);
  const code = new URLSearchParams(location.search).get('partita');
  if (code) join(code); // riconnessione/link condiviso
});
socket.on('lobby', renderLobby);

// ------------------------------------------------------------------ stato
socket.on('state', s => { app.state = s; refresh(); });
socket.on('combat', r => {
  if (r.kind === 'battle') { onBattle(r); return; }
  app.lastCombat = r;
  const A = unit(r.attackerId), D = unit(r.defenderId);
  if (A && D) {
    const v = r.volleys[0];
    app.effects.push({ from: A, to: D, ranged: r.ranged, text: v.killed ? `-${v.killed}` : (v.hits ? `${v.hits} colpi` : 'mancato'), start: performance.now(), dur: 1400 });
    if (r.volleys[1]) { const w = r.volleys[1]; app.effects.push({ from: D, to: A, ranged: false, text: w.killed ? `-${w.killed}` : 'risposta', start: performance.now() + 500, dur: 1400 }); }
  }
  renderCombat();
  if (currentTab !== 'log') $('#log-badge').hidden = false;
});

window.bsApp = app; // utile per debug e test end-to-end
const unit = id => app.state?.units.find(u => u.id === id);
const alive = u => u.men.filter(h => h > 0).length;
const myTurn = () => app.state?.phase === 'playing' && app.state.active === app.side;
const selUnit = () => unit(app.sel.unitId);
const opts = () => ({ heroes: app.state?.heroes, sideEffects: app.state?.sideEffects });

function send(action) {
  socket.emit('action', action, res => { if (!res.ok) toast(res.error); });
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2500);
}

// ------------------------------------------------------------------ mappa
const canvas = $('#map');
const ctx = canvas.getContext('2d');
// ---- vista della mappa: riempie tutto il riquadro, zoom con rotellina/pizzico, trascinamento
const cam = { zoom: 1, ox: 0, oy: 0, dpr: 1, min: 0.3, max: 3 };
window.bsCam = cam;
let mapW = 0, mapH = 0;
function resizeCanvas() {
  const wrap = $('#mapwrap');
  cam.dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(wrap.clientWidth * cam.dpr); canvas.height = Math.round(wrap.clientHeight * cam.dpr);
  canvas.style.width = wrap.clientWidth + 'px'; canvas.style.height = wrap.clientHeight + 'px';
}
function fitCanvas(mode = 'cover') {
  if (!app.map) return;
  resizeCanvas();
  const W = canvas.width / cam.dpr, H = canvas.height / cam.dpr;
  const contain = Math.min(W / mapW, H / mapH), cover = Math.max(W / mapW, H / mapH);
  cam.min = contain * 0.9; cam.max = Math.max(3, cover * 2.5);
  cam.zoom = mode === 'cover' ? cover : contain;
  cam.ox = (W - mapW * cam.zoom) / 2; cam.oy = (H - mapH * cam.zoom) / 2;
  clampCam();
}
function clampCam() {
  const W = canvas.width / cam.dpr, H = canvas.height / cam.dpr;
  const mw = mapW * cam.zoom, mh = mapH * cam.zoom;
  cam.ox = mw <= W ? (W - mw) / 2 : Math.min(0, Math.max(W - mw, cam.ox));
  cam.oy = mh <= H ? (H - mh) / 2 : Math.min(0, Math.max(H - mh, cam.oy));
}
function zoomAt(f, sx, sy) {
  const z = Math.min(cam.max, Math.max(cam.min, cam.zoom * f));
  cam.ox = sx - (sx - cam.ox) * (z / cam.zoom); cam.oy = sy - (sy - cam.oy) * (z / cam.zoom);
  cam.zoom = z; clampCam();
}
addEventListener('resize', () => {
  if (!app.map) return;
  const W0 = canvas.width / cam.dpr, H0 = canvas.height / cam.dpr;
  const cx = (W0 / 2 - cam.ox) / cam.zoom, cy = (H0 / 2 - cam.oy) / cam.zoom; // centro attuale
  resizeCanvas();
  const W = canvas.width / cam.dpr, H = canvas.height / cam.dpr;
  cam.min = Math.min(W / mapW, H / mapH) * 0.9;
  cam.zoom = Math.max(cam.zoom, cam.min);
  cam.ox = W / 2 - cx * cam.zoom; cam.oy = H / 2 - cy * cam.zoom; clampCam();
});
const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const p = local(e); zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
}, { passive: false });
// trascinamento e pizzico con i pointer events (mouse, touch, penna)
const pointers = new Map();
let drag = null, dragged = false, pinch = null;
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, local(e));
  if (pointers.size === 1) { drag = { ...local(e), ox: cam.ox, oy: cam.oy }; dragged = false; }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.zoom }; drag = null;
  }
});
canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, local(e));
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const f = (pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d) / cam.zoom;
    zoomAt(f, (a.x + b.x) / 2, (a.y + b.y) / 2); dragged = true; return;
  }
  if (drag) {
    const p = local(e), dx = p.x - drag.x, dy = p.y - drag.y;
    if (!dragged && Math.hypot(dx, dy) > 5) { dragged = true; canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging'); }
    if (dragged) { cam.ox = drag.ox + dx; cam.oy = drag.oy + dy; clampCam(); }
  }
});
const endPointer = e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!pointers.size) { drag = null; canvas.classList.remove('dragging'); }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
document.querySelector('#map-controls').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const W = canvas.width / cam.dpr, H = canvas.height / cam.dpr;
  if (b.dataset.z === 'in') zoomAt(1.25, W / 2, H / 2);
  if (b.dataset.z === 'out') zoomAt(0.8, W / 2, H / 2);
  if (b.dataset.z === 'fit') fitCanvas('contain');
  if (b.dataset.z === 'fill') fitCanvas('cover');
});

function eventHex(e) {
  const p = local(e);
  const h = pixelToHex((p.x - cam.ox) / cam.zoom, (p.y - cam.oy) / cam.zoom, HEX);
  if (h.col < 0 || h.row < 0 || h.col >= app.map.cols || h.row >= app.map.rows) return null;
  return h;
}

function currentOptions() {
  const u = selUnit();
  if (!u || !app.state || u.side !== app.side || !myTurn() || alive(u) === 0) return { reach: null, targets: null };
  return {
    reach: u.moved ? null : reachable(app.map, app.state.units, u, opts()),
    targets: u.attacked ? null : attackTargets(app.state.units, u, opts()),
  };
}

canvas.addEventListener('mousemove', e => {
  if (!app.map) return;
  const h = eventHex(e);
  app.hover = h;
  const tip = $('#map-tooltip');
  if (h) {
    const t = terrainInfo(app.map.terrain[h.row * app.map.cols + h.col]);
    const u = app.state?.units.find(x => x.col === h.col && x.row === h.row && alive(x));
    tip.innerHTML = `${t.name}${u ? ` · <b>${typeName(u.type)}</b> (${SIDE_NAME[u.side]}, ${alive(u)} uomini)` : ''}`;
    const r = $('#mapwrap').getBoundingClientRect();
    tip.style.left = `${e.clientX - r.left + 14}px`; tip.style.top = `${e.clientY - r.top + 14}px`; tip.hidden = false;
  } else tip.hidden = true;
  renderHexInfo();
});
canvas.addEventListener('mouseleave', () => { app.hover = null; $('#map-tooltip').hidden = true; });

canvas.addEventListener('click', e => {
  if (!app.state || dragged) { dragged = false; return; }
  const h = eventHex(e); if (!h) return;
  const clicked = app.state.units.find(u => u.col === h.col && u.row === h.row && alive(u));
  const { reach, targets } = currentOptions();
  const u = selUnit();
  if (clicked && u && clicked.side !== u.side && targets?.some(t => t.id === clicked.id)) {
    send({ type: 'attack', unitId: u.id, targetId: clicked.id }); return;
  }
  if (clicked) { app.sel.unitId = clicked.id; if (currentTab !== 'cards' && currentTab !== 'tactics') showTab('unit'); refresh(); return; }
  if (u && reach?.some(r => r.col === h.col && r.row === h.row)) {
    send({ type: 'move', unitId: u.id, col: h.col, row: h.row }); return;
  }
  app.sel.unitId = null; refresh();
});

function loop() {
  if (app.terrain && app.state) {
    const { reach, targets } = currentOptions();
    app.effects = app.effects.filter(f => performance.now() - f.start < f.dur);
    drawFrame(ctx, app.terrain, {
      map: app.map, units: app.state.units, active: app.state.active, selectedId: app.sel.unitId,
      reach, targets, hover: app.hover, effects: app.effects.filter(f => performance.now() >= f.start),
      showDeploy: false, cam,
    });
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ------------------------------------------------------------------ carte
function showHero(id) {
  const m = $('#hero-modal');
  m.innerHTML = heroCardHTML(id, { used: false });
  m.hidden = false;
}
$('#hero-modal').addEventListener('click', () => ($('#hero-modal').hidden = true));

// ingrandimento della carta al passaggio del mouse
const preview = $('#card-preview');
$('#cardbar').addEventListener('mouseover', e => {
  const c = e.target.closest('.troop-mini, .hero-mini');
  if (!c) return;
  if (preview.dataset.for === c.dataset.unit && !preview.hidden) return;
  const u = unit(c.dataset.unit); if (!u) return;
  preview.innerHTML = u.type === 'comandante' && u.heroId ? heroCardHTML(u.heroId) : troopCardHTML(u.type);
  preview.dataset.for = c.dataset.unit;
  const r = c.getBoundingClientRect();
  const Z = 0.86, w = 300 * Z; // #card-preview usa zoom: le coordinate vanno divise per Z
  preview.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) / Z}px`;
  preview.style.top = `${(r.bottom + 6) / Z}px`;
  preview.hidden = false;
});
$('#cardbar').addEventListener('mouseleave', () => { preview.hidden = true; });
$('#cardbar').addEventListener('mouseout', e => {
  if (!e.relatedTarget?.closest?.('.troop-mini, .hero-mini')) preview.hidden = true;
});
$('#special-slots').addEventListener('click', e => {
  const s = e.target.closest('[data-special]');
  if (s) { app.sel.cardUid = app.sel.cardUid === s.dataset.special ? null : s.dataset.special; refresh(); }
});
$('#cardbar').addEventListener('click', e => {
  const tinfo = e.target.closest('[data-troop-info]');
  if (tinfo) { e.stopPropagation(); const m = $('#hero-modal'); m.innerHTML = troopCardHTML(tinfo.dataset.troopInfo); m.hidden = false; return; }
  const info = e.target.closest('[data-hero-info]');
  if (info) { e.stopPropagation(); showHero(info.dataset.heroInfo); return; }
  if (e.target.closest('[data-hero-use]')) {
    const h = HEROES[app.state.heroes[app.side]];
    send({ type: 'hero' }); toast(`${h.name}: «${h.active.name}»!`); return;
  }
  const c = e.target.closest('[data-unit]');
  if (c) { app.sel.unitId = c.dataset.unit; if (currentTab !== 'cards' && currentTab !== 'tactics') showTab('unit'); refresh(); return; }
  const s = e.target.closest('[data-special]');
  if (s) { app.sel.cardUid = app.sel.cardUid === s.dataset.special ? null : s.dataset.special; refresh(); }
});

// ------------------------------------------------------------------ battaglia campale
function onBattle(r) {
  app.lastBattle = r;
  const now = performance.now();
  const byId = id => unit(id);
  // linee di scontro verso il bersaglio preferito e perdite sopra ogni plotone
  r.platoons.forEach((p, i) => {
    const u = byId(p.id); if (!u) return;
    const fav = Object.entries(p.targets).sort((a, b) => b[1] - a[1])[0];
    if (fav) {
      const t = app.state.units.filter(e => e.side !== u.side && e.type === fav[0]).sort((a, b) => distance(a, u) - distance(b, u))[0];
      if (t) app.effects.push({ from: u, to: t, ranged: u.type === 'arciere', text: '', start: now + i * 60, dur: 1800 });
    }
    const lost = p.before.filter(h => h > 0).length - p.after.filter(h => h > 0).length;
    if (lost) app.effects.push({ from: u, to: u, ranged: false, text: `-${lost}`, start: now + 700 + i * 60, dur: 2200 });
  });
  openBattleReport(r);
  renderBattleLast();
}
function openBattleReport(r = app.lastBattle) {
  if (!r) return;
  const s = app.state;
  const el = $('#battle-report');
  el.querySelector('.br-panel').innerHTML = battleReportHTML(r, { units: s?.units, heroes: s?.heroes, turn: r.turn ?? s?.turn, mySide: app.side, ended: s?.phase === 'ended', winner: s?.winner });
  el.hidden = false;
}
$('#battle-report').addEventListener('click', e => {
  if (e.target.id === 'battle-report' || e.target.closest('.br-close')) $('#battle-report').hidden = true;
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#battle-report').hidden = true; });
function renderBattleLast() {
  const r = app.lastBattle ?? app.state?.lastBattle;
  const el = $('#battle-last');
  el.hidden = !r;
  if (!r) return;
  el.innerHTML = `<h3>Ultima battaglia</h3>${battleSummaryHTML(r)}<button class="battle-cta primary" id="btn-open-report">Apri il rapporto di battaglia</button>`;
  $('#btn-open-report').onclick = () => openBattleReport(app.lastBattle ?? app.state.lastBattle);
}

// ------------------------------------------------------------------ pannello
let currentTab = 'battle';
function showTab(t) {
  currentTab = t;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('active', p.dataset.pane === t));
  if (t === 'log') $('#log-badge').hidden = true;
}
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) showTab(b.dataset.tab); });
$('#btn-endturn').onclick = () => { send({ type: 'endTurn' }); app.sel.unitId = null; app.sel.cardUid = null; };
$('#btn-lobby').onclick = () => { location.href = '/'; };
$('#btn-deselect').onclick = () => { app.sel.unitId = null; app.sel.cardUid = null; refresh(); };

function refresh() {
  const s = app.state; if (!s) return;
  renderCardbar({ commander: $('#commander-slot'), troops: $('#troop-cards'), special: $('#special-slots') }, s, app.side, app.sel);
  $('#special-panel').hidden = app.side === 'spectator';
  if (app.sel.cardUid && !s.hands[app.side]?.some(c => c.uid === app.sel.cardUid)) app.sel.cardUid = null;
  renderGameInfo(); renderTactics(); renderSelection(); renderArmy(); renderLog(); renderHexInfo(); renderBattleLast();
  $('#btn-endturn').disabled = !myTurn();
}

// ------------------------------------------------------------------ tattiche
let orderTarget = 'army'; // 'army' | 'unit'
function renderTactics() {
  const s = app.state;
  $('#deploy-panel').innerHTML = `<h3>Schieramento</h3>` + Object.values(DEPLOYMENTS).map(d =>
    `<div class="tactic-tile ${s.deployment === d.id ? 'active' : ''}"><span class="ti">${d.icon}</span>
      <span><b>${d.name}</b>${s.deployment === d.id ? ' <em class="in-use">in uso</em>' : ''}<small>${d.description}</small></span></div>`).join('');
  const u = selUnit();
  const own = u && u.side === app.side && alive(u) > 0;
  if (orderTarget === 'unit' && !own) orderTarget = 'army';
  const can = myTurn() && app.side !== 'spectator';
  $('#tactics-panel').innerHTML = `<h3>Tattiche di battaglia</h3>
    <div class="seg"><button data-target="army" class="${orderTarget === 'army' ? 'on' : ''}">Tutto l'esercito</button>
      <button data-target="unit" class="${orderTarget === 'unit' ? 'on' : ''}" ${own ? '' : 'disabled'}>${own ? typeName(u.type).replace('Fanteria pesante — ', '') : 'Plotone selezionato'}</button></div>
    ${Object.values(TACTICS).map(t => `<button class="tactic-tile btn ${t.army ? 'featured' : ''}" data-tactic="${t.id}" ${can && !(t.army && (orderTarget === 'unit' || s.battleTurn?.[app.side] === s.turn)) ? '' : 'disabled'}>
      <span class="ti">${t.icon}</span><span><b>${t.name}</b><small>${t.text}</small></span></button>`).join('')}
    ${can ? '' : '<p class="muted">Gli ordini si danno nel proprio turno.</p>'}`;
}
$('#tactics-panel').addEventListener('click', e => {
  const t = e.target.closest('[data-target]');
  if (t && !t.disabled) { orderTarget = t.dataset.target; renderTactics(); return; }
  const b = e.target.closest('[data-tactic]');
  if (b && !b.disabled) {
    const u = selUnit();
    if (TACTICS[b.dataset.tactic].army) { send({ type: 'battle' }); return; }
    send({ type: 'order', tactic: b.dataset.tactic, ...(orderTarget === 'unit' && u ? { unitId: u.id } : {}) });
  }
});

function renderGameInfo() {
  const s = app.state;
  const p = side => s.players[side] ? `<span class="dot ${s.players[side].connected ? 'on' : ''}"></span>${s.players[side].name}` : '<span class="muted">in attesa…</span>';
  let banner;
  if (s.phase === 'waiting') banner = `<div class="turn-banner theirs">In attesa dell'avversario — condividi il codice</div>`;
  else if (s.phase === 'ended') banner = `<div class="turn-banner mine">Vittoria: esercito ${SIDE_NAME[s.winner]}!</div>`;
  else banner = `<div class="turn-banner ${myTurn() ? 'mine' : 'theirs'}">Turno ${s.turn} · ${myTurn() ? 'Tocca a te!' : `Muove ${SIDE_NAME[s.active]}`}</div>`;
  $('#game-info').innerHTML = `<h3>${SCENARIOS[s.scenario].name}</h3>
    <dl class="kv"><dt>Codice</dt><dd><span class="code">${s.code}</span></dd>
    <dt class="side-red">Rosso</dt><dd>${p('red')}</dd><dt class="side-blue">Blu</dt><dd>${p('blue')}</dd>
    <dt>Tu sei</dt><dd class="side-${app.side}">${SIDE_NAME[app.side]}</dd>
    ${['red', 'blue'].filter(x => s.heroes?.[x]).map(x => `<dt class="side-${x}">Eroe</dt><dd><a href="#" data-show-hero="${s.heroes[x]}">${HEROES[s.heroes[x]].name}</a>${s.heroUsed[x] ? ' <span class="muted">(abilità usata)</span>' : ''}</dd>`).join('')}
    </dl>`;
  $('#turn-plaque').innerHTML = banner;
  $('#game-info').querySelectorAll('[data-show-hero]').forEach(a => (a.onclick = ev => { ev.preventDefault(); showHero(a.dataset.showHero); }));
}

function renderSelection() {
  const el = $('#selection-info');
  const u = selUnit();
  const card = app.sel.cardUid && app.state.hands[app.side]?.find(c => c.uid === app.sel.cardUid);
  let html = '<h3>Selezione</h3>';
  if (u) {
    const info = unitInfo(u);
    const a = alive(u);
    const t = terrainInfo(app.map.terrain[u.row * app.map.cols + u.col]);
    const totHp = u.men.reduce((x, h) => x + h, 0);
    const fx = Object.entries(u.effects || {}).map(([k, v]) => `${k} ${v}`).join(', ');
    html += `<b class="side-${u.side}">${info.icon} ${info.name}</b>${u.heroId ? `<div class="muted"><i>${HEROES[u.heroId].epithet}</i></div>` : ""} <span class="muted">(${SIDE_NAME[u.side]})</span>
      <div class="bar"><div style="width:${100 * a / info.men}%;background:#6fae4f"></div></div>
      <dl class="kv"><dt>Uomini</dt><dd>${a} / ${info.men}</dd><dt>PV totali</dt><dd>${totHp} / ${info.men * info.hp}</dd>
      <dt>CA</dt><dd>${info.armorClass}${t.defense ? ` (${t.defense > 0 ? '+' : ''}${t.defense} ${t.name})` : ''}</dd>
      <dt>Danno</dt><dd>${info.damage}</dd>
      <dt>Bonus vs</dt><dd>${info.bonusVs.map(typeName).join(', ') || 'nessuno'}</dd>
      <dt>Malus contro</dt><dd>${info.malusVs.map(typeName).join(', ') || 'nessuno'}</dd>
      <dt>Movimento</dt><dd>${movePoints(u, opts())} <span class="provisional">provv.</span></dd>
      <dt>Gittata</dt><dd>${attackRange(u, opts())} <span class="provisional">provv.</span></dd>
      <dt>Stato</dt><dd>${u.side === app.state.active ? `${u.moved ? 'ha mosso' : 'può muovere'} · ${u.attacked ? 'ha attaccato' : 'può attaccare'}` : '—'}</dd>
      ${fx ? `<dt>Effetti</dt><dd>${fx}</dd>` : ''}</dl>`;
    if (u.side === app.side && myTurn()) html += `<p class="muted">Clicca un esagono chiaro per muovere, un nemico cerchiato per attaccare (rosso = mischia, arancio = tiro).</p>`;
  }
  let cp = '';
  if (card) {
    const sc = SPECIAL_CARDS[card.card];
    const can = u && u.side === app.side && myTurn();
    cp = `<h3>Carta scelta</h3><b>${sc.icon} ${sc.name}</b><p>${sc.text}</p>
      <button id="btn-play-card" class="primary" ${can ? '' : 'disabled'}>Gioca su ${u ? typeName(u.type) : '…'}</button>
      ${can ? '' : '<p class="muted">Seleziona prima un tuo plotone (nel tuo turno).</p>'}`;
  }
  $('#card-play').innerHTML = cp; $('#card-play').hidden = !card;
  $('#cards-badge').textContent = app.state.hands[app.side]?.length ?? '';
  if (!u) html += '<p class="muted">Seleziona un plotone sulla mappa o dalla sua carta in alto.</p>';
  el.innerHTML = html;
  const b = $('#btn-play-card');
  if (b) b.onclick = () => { send({ type: 'card', cardUid: card.uid, unitId: u.id }); app.sel.cardUid = null; };
}

function renderHexInfo() {
  const el = $('#hex-info');
  if (!app.map) return;
  const h = app.hover ?? (selUnit() ? { col: selUnit().col, row: selUnit().row } : null);
  if (!h) { el.innerHTML = '<h3>Terreno</h3><p class="muted">Passa sopra la mappa.</p>'; return; }
  const id = app.map.terrain[h.row * app.map.cols + h.col];
  const t = TERRAIN[id];
  const u = selUnit();
  el.innerHTML = `<h3>Terreno</h3><b>${t.name}</b> <span class="muted">(${h.col},${h.row})</span>
    <dl class="kv"><dt>Costo movimento</dt><dd>${isFinite(t.cost) ? t.cost : 'invalicabile'}</dd>
    <dt>Difesa</dt><dd>${t.defense > 0 ? '+' : ''}${t.defense} CA</dd>
    ${t.attackBonus ? `<dt>Attacco</dt><dd>+${t.attackBonus}</dd>` : ''}
    ${u ? `<dt>Distanza</dt><dd>${distance(u, h)} esagoni</dd>` : ''}</dl>`;
}

function renderArmy() {
  const s = app.state;
  const row = side => {
    const us = s.units.filter(u => u.side === side);
    const a = us.reduce((x, u) => x + alive(u), 0), tot = us.reduce((x, u) => x + u.men.length, 0);
    const pl = us.filter(u => alive(u) > 0).length;
    return `<div class="side-${side}">${SIDE_NAME[side]}: ${a}/${tot} uomini · ${pl}/${us.length} plotoni</div>
      <div class="bar"><div style="width:${100 * a / tot}%;background:${side === 'red' ? '#a3242a' : '#23488f'}"></div></div>`;
  };
  $('#army-stats').innerHTML = `<h3>Eserciti</h3>${row('red')}${row('blue')}`;
}

function renderLog() {
  const ol = $('#log');
  ol.innerHTML = app.state.log.slice().reverse().map(l => `<li class="${l.kind}">${l.text}</li>`).join('');
  ol.start = app.state.log.length;
}

function renderCombat() {
  const r = app.lastCombat; if (!r) return;
  const html = r.volleys.map(v => {
    const A = unit(v.attacker), D = unit(v.defender);
    return `<p><b class="side-${A.side}">${typeName(A.type)}</b> → <b class="side-${D.side}">${typeName(D.type)}</b><br>
      <span class="muted">d20 ${v.modTot >= 0 ? '+' : ''}${v.modTot}${v.mods.length ? ` (${v.mods.map(m => `${m.label} ${m.value > 0 ? '+' : ''}${m.value}`).join(', ')})` : ''}
      contro ${v.target} (${v.defParts.map(p => `${p.label} ${p.value}`).join(' + ')})</span></p>
      <div class="rolls">${v.rolls.map(x => `<span class="${x.d20 === 20 ? 'crit' : x.hit ? 'hit' : ''}" title="totale ${x.total}">${x.d20}${x.hit ? `→${x.dmg}` : ''}</span>`).join('')}</div>
      <p>${v.hits} colpi, <b>${v.killed}</b> caduti</p>`;
  }).join('');
  $('#combat-detail').innerHTML = `<h3>Ultimo scontro ${r.ranged ? '(tiro)' : '(mischia)'}</h3>${html}<p class="provisional">Regole di combattimento provvisorie.</p>`;
}
