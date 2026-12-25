import { pixelToHex, mapPixelSize, distance } from '/shared/hex.js';
import { SCENARIOS } from '/shared/scenarios.js';
import { typeInfo, typeName, unitInfo } from '/shared/troops.js';
import { HEROES, HERO_IDS, heroesOf } from '/shared/heroes.js';
import { heroCardHTML, enableTilt } from './heroCard.js';
import { troopCardHTML } from './troopCard.js';
import { TERRAIN, terrainInfo } from '/shared/terrain.js';
import { SPECIAL_CARDS } from '/shared/specialCards.js';
import { FORMATIONS, ROLE_NAMES, formationOf } from '/shared/formations.js';
import { TACTICS } from '/shared/tactics.js';
import { openSaveDialog, mountSavesList } from './saveUI.js';
import { reachable, attackTargets, movePoints, attackRange } from '/shared/rules.js';
import { renderTerrain, drawFrame, HEX, SCALE } from './mapRenderer.js';
import { renderCardbar } from './cards.js';
import { battleReportHTML, battleSummaryHTML } from './battleReport.js';
import { heroArtSVG } from './heroArt.js';
import { victoryHTML } from './victory.js';
import { sound } from './audio.js';
import { troopIconSVG } from './troopArt.js';
import { initTraining, lastTrainingRequest } from './training.js';
import { DIFFICULTIES } from '/shared/training.js';
import { initHelp } from './help.js';
import { startBattleTour, TUTORIAL_BATTLE } from './battleTour.js';
import { siegeSceneSVG } from './siegeArt.js';
import { ENGINES, ENGINE_IDS, WALLS, SIEGE_RULES, FRONTAGE, provisionDays, daysText, wallsAC, assaultFrontage, campCostOf } from '/shared/siege.js';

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
  sel: { unitId: null, cardUid: null, group: [] }, hover: null, effects: [], lastCombat: null,
};

// ------------------------------------------------------------------ lobby
let chosenScenario = 'citta_murata';
// prima si sceglie la campagna, poi uno degli eroi di quella campagna
const THEATRE_INFO = {
  italia: { title: '⚑ Campagna d\'Italia', desc: 'Guida il tuo condottiero sulla grande mappa dell\'Italia del 1176: marcia, conquista le città e, quando incontri un esercito nemico, si combatte la battaglia sul campo.', heroes: 'Scegli il tuo condottiero' },
  crociata: { title: '✠ La prima crociata', desc: 'Guida un principe crociato dal Bosforo a Gerusalemme: Nicea, il Tauro, Antiochia, Edessa, la via del mare. Ogni esercito incontrato è una battaglia sul campo.', heroes: 'Scegli il tuo principe crociato' },
};
let chosenTheatre = THEATRE_INFO[localStorage.getItem('bs-theatre')] ? localStorage.getItem('bs-theatre') : 'italia';
let chosenHero = localStorage.getItem('bs-hero') || HERO_IDS[0];
if (!HERO_IDS.includes(chosenHero)) chosenHero = HERO_IDS[0];
// pannello degli eroi: mode 'campaign' (eroi della campagna scelta) o 'battle' (tutti gli eroi)
let panelMode = 'campaign';
const panelHeroes = () => panelMode === 'battle' ? HERO_IDS : heroesOf(chosenTheatre);
function renderHeroPicker() {
  const ids = panelHeroes();
  if (!ids.includes(chosenHero)) chosenHero = localStorage.getItem(`bs-hero-${chosenTheatre}`) || ids[0];
  if (!ids.includes(chosenHero)) chosenHero = ids[0];
  $('#hero-picker').innerHTML = ids.map(id => heroCardHTML(id, { selectable: true, selected: id === chosenHero })).join('');
  document.querySelectorAll('.hero-chosen').forEach(el => (el.textContent = HEROES[chosenHero].name));
  const T = THEATRE_INFO[chosenTheatre];
  const battle = panelMode === 'battle';
  $('#ce-title').textContent = battle ? '⚔ Nuova battaglia' : T.title;
  $('#ce-desc').textContent = battle ? 'Scegli l\'eroe che guiderà il tuo esercito nelle battaglie, poi chiudi il pannello e crea o raggiungi una partita.' : T.desc;
  $('#hero-head-text').textContent = battle ? 'Scegli il tuo eroe' : T.heroes;
  $('#campaign-panel .cp-btns').hidden = battle;
  $('#campaign-panel').classList.toggle('crusade', !battle && chosenTheatre === 'crociata');
}
function openHeroPanel(mode) {
  panelMode = mode;
  if (mode === 'campaign') chosenHero = localStorage.getItem(`bs-hero-${chosenTheatre}`) || chosenHero;
  renderHeroPicker();
  $('#campaign-panel').hidden = false;
}
const closeHeroPanel = () => { $('#campaign-panel').hidden = true; document.querySelectorAll('.hero-chosen').forEach(el => (el.textContent = HEROES[chosenHero].name)); };
document.querySelectorAll('.hero-chosen').forEach(el => (el.textContent = HEROES[chosenHero].name));
enableTilt();
$('#theatre-picker').addEventListener('click', e => {
  const c = e.target.closest('[data-theatre]'); if (!c) return;
  chosenTheatre = c.dataset.theatre; localStorage.setItem('bs-theatre', chosenTheatre);
  openHeroPanel('campaign');
});
$('#btn-battle-hero').onclick = e => { e.preventDefault(); openHeroPanel('battle'); };
$('#campaign-panel').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('.cp-close')) closeHeroPanel(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#campaign-panel').hidden) closeHeroPanel(); });
$('#hero-picker').addEventListener('click', e => {
  const c = e.target.closest('[data-hero]'); if (!c) return;
  chosenHero = c.dataset.hero; localStorage.setItem('bs-hero', chosenHero);
  if (panelMode === 'campaign') localStorage.setItem(`bs-hero-${chosenTheatre}`, chosenHero);
  renderHeroPicker();
});
$('#player-name').value = localStorage.getItem('bs-name') || '';
function renderScenarios() {
  $('#scenario-select').innerHTML = Object.entries(SCENARIOS).map(([id, s]) =>
    `<option value="${id}" ${id === chosenScenario ? 'selected' : ''}>${s.name}</option>`).join('');
  $('#scenario-desc').textContent = SCENARIOS[chosenScenario]?.description ?? '';
}
renderScenarios();
$('#scenario-select').onchange = e => { chosenScenario = e.target.value; renderScenarios(); };
const playerName = () => { const n = $('#player-name').value.trim(); localStorage.setItem('bs-name', n); return n; };
function onEntered(res) {
  document.documentElement.classList.remove('entering');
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
// mentre si è nella lobby si prepara in sottofondo la mappa della campagna (una volta per browser):
// così aprendo la campagna la mappa è già nella cache
function prewarmCampaignMap() {
  if ($('#lobby').hidden || new URLSearchParams(location.search).has('partita')) return;
  const idle = window.requestIdleCallback ?? (f => setTimeout(f, 200));
  idle(async () => {
    const [{ renderCampaign, CHEX, MAP_VERSION }, { hasMap, saveMap }] = await Promise.all([import('./campaignRenderer.js'), import('./mapCache.js')]);
    const key = `campagna-v${MAP_VERSION}-${CHEX}`;
    if (await hasMap(key) || $('#lobby').hidden) return;
    const cv = await renderCampaign();
    await saveMap(key, cv);
    console.log('[mappa] preparata nella lobby');
  }, { timeout: 4000 });
}
setTimeout(prewarmCampaignMap, 1500);

// campagne (mappa principale): Italia 1176 o prima crociata 1097
const goCampaign = q => { playerName(); localStorage.setItem('bs-hero', chosenHero); location.href = `/campagna.html${q}`; };
$('#btn-campaign').onclick = () => goCampaign(`?nuova=1&teatro=${chosenTheatre}`);
$('#btn-campaign-join').onclick = () => { const c = $('#campaign-code').value.trim().toUpperCase(); if (c) goCampaign(`?campagna=${c}`); };
if (localStorage.getItem('bs-campaign')) { $('#btn-campaign-resume').hidden = false; $('#btn-campaign-resume').onclick = () => goCampaign(`?campagna=${localStorage.getItem('bs-campaign')}`); }
$('#btn-create').onclick = () => socket.emit('game:create', { name: playerName(), scenario: chosenScenario, token, hero: chosenHero }, onEntered);
// modalità allenamento: eserciti e avversario a scelta, contro il computer
const startTraining = req => socket.emit('game:training', { ...req, name: playerName(), token, hero: chosenHero }, res => { training.close(); onEntered(res); });
const training = initTraining({ hero: () => chosenHero, start: startTraining });
$('#btn-training').onclick = () => training.open();
// tutorial: una battaglia facile già pronta, con la guida passo per passo
function startTutorial() {
  if (app.state) { location.href = '/?tutorial=1'; return; } // da un'altra partita si riparte da capo
  app.tutorial = true;
  startTraining(TUTORIAL_BATTLE);
}
$('#btn-tutorial').onclick = startTutorial;
$('#tutorial-entry').classList.toggle('seen', !!localStorage.getItem('bs-help-seen'));
if (new URLSearchParams(location.search).has('tutorial')) { document.documentElement.classList.add('entering'); socket.once('connect', startTutorial); }
{
  const q = new URLSearchParams(location.search).get('allenamento');
  if (q === 'rigioca') { document.documentElement.classList.add('entering'); socket.once('connect', () => startTraining(lastTrainingRequest())); }
  else if (q) { history.replaceState(null, '', '/'); training.open(); }
}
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
socket.on('state', s => {
  const prev = app.state;
  app.state = s;
  if (prev && prev.phase === 'playing' && s.phase === 'playing' && prev.active !== s.active) turnFlash(s);
  refresh();
});
socket.on('combat', r => {
  if (r.kind === 'battle') {
    const kills = r.clashes.reduce((a, c) => a + c.losses.red.dead + c.losses.blue.dead, 0);
    sound.play('horn');
    setTimeout(() => { sound.play('clash', 10); sound.battle(1.5); }, 1500); // spade e urla in lontananza, insieme
    setTimeout(() => sound.play('fall', Math.ceil(kills / 6)), 2600);
    onBattle(r); return;
  }
  { const k = r.volleys.reduce((a, v) => a + v.killed, 0); sound.play('clash', 5); if (k) setTimeout(() => sound.play('fall', k), 500); }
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

// annuncio grande al cambio di turno: chiarisce di chi è la mossa
function turnFlash(s) {
  let el = document.querySelector('#turn-flash');
  if (!el) { el = document.createElement('div'); el.id = 'turn-flash'; document.querySelector('#mapwrap').appendChild(el); }
  const mine = s.active === app.side;
  el.className = mine ? 'mine' : 'theirs';
  el.innerHTML = mine ? `<b>Turno ${s.turn}</b><span>Tocca a te!</span>` : `<b>${app.side === 'red' || app.side === 'blue' ? 'Fine del tuo turno' : `Turno ${s.turn}`}</b><span>Muove ${SIDE_NAME[s.active]}${s.bot === s.active ? ' (computer)' : ''}…</span>`;
  el.hidden = false; void el.offsetWidth; el.classList.add('show');
  clearTimeout(turnFlash.h); turnFlash.h = setTimeout(() => (el.hidden = true), 1600);
  if (mine) sound.play('yourTurn');
}
window.bsApp = app; window.bsSound = sound; // utile per debug e test end-to-end
const unit = id => app.state?.units.find(u => u.id === id);
const alive = u => u.men.filter(h => h > 0).length;
// di turno e con gli eserciti che si fronteggiano (fase 1): si può manovrare
const stageOf = () => app.state?.stage ?? 'facing';
const myTurn = () => app.state?.phase === 'playing' && app.state.active === app.side && stageOf() === 'facing';
const isPlayer = () => app.side === 'red' || app.side === 'blue';
const selUnit = () => unit(app.sel.unitId);
// gruppo selezionato: plotoni propri vivi
const groupUnits = () => app.sel.group.map(unit).filter(u => u && u.side === app.side && alive(u) > 0);
function setGroup(ids) {
  app.sel.group = ids;
  app.sel.unitId = ids[0] ?? null;
  if (ids.length > 1 && currentTab !== 'tactics') showTab('tactics');
  refresh();
}
const opts = () => ({ heroes: app.state?.heroes, sideEffects: app.state?.sideEffects });

function send(action) {
  socket.emit('action', action, res => {
    if (!res.ok) { toast(res.error); sound.play('error'); return; }
    if (action.type === 'move' || action.type === 'formation' || (action.type === 'order' && action.tactic !== 'attacca')) sound.play('move');
    if (action.type === 'endTurn') sound.play('endTurn');
  });
}
// l'audio parte al primo gesto dell'utente (regole dei browser)
const unlockAudio = () => sound.unlock();
addEventListener('pointerdown', unlockAudio, { once: true });
addEventListener('keydown', unlockAudio, { once: true });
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
// Mouse: sinistro + trascina = riquadro di selezione; destro/centrale (o spazio + sinistro) = sposta la mappa.
// Touch: un dito sposta, due dita zoom.
let spaceHeld = false;
addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { spaceHeld = true; canvas.classList.add('pan-ready'); e.preventDefault(); } });
addEventListener('keyup', e => { if (e.code === 'Space') { spaceHeld = false; canvas.classList.remove('pan-ready'); } });
canvas.addEventListener('contextmenu', e => e.preventDefault());
let box = null;
const boxEl = $('#select-box');
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, local(e));
  const mouse = e.pointerType === 'mouse';
  if (pointers.size === 1) {
    dragged = false;
    if (mouse && e.button === 0 && !spaceHeld) { box = { ...local(e), add: e.shiftKey || e.ctrlKey }; drag = null; }
    else { drag = { ...local(e), ox: cam.ox, oy: cam.oy }; box = null; }
  }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.zoom }; drag = null; box = null;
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
  const p = local(e);
  if (box) {
    const dx = p.x - box.x, dy = p.y - box.y;
    if (!dragged && Math.hypot(dx, dy) > 6) { dragged = true; canvas.setPointerCapture(e.pointerId); boxEl.hidden = false; }
    if (dragged) {
      box.x2 = p.x; box.y2 = p.y;
      Object.assign(boxEl.style, { left: `${Math.min(box.x, p.x)}px`, top: `${Math.min(box.y, p.y)}px`, width: `${Math.abs(dx)}px`, height: `${Math.abs(dy)}px` });
    }
    return;
  }
  if (drag) {
    const dx = p.x - drag.x, dy = p.y - drag.y;
    if (!dragged && Math.hypot(dx, dy) > 5) { dragged = true; canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging'); }
    if (dragged) { cam.ox = drag.ox + dx; cam.oy = drag.oy + dy; clampCam(); }
  }
});
// unità proprie dentro il riquadro (in coordinate schermo)
async function finishBox() {
  const { center } = await import('/shared/hex.js');
  const x1 = Math.min(box.x, box.x2), x2 = Math.max(box.x, box.x2), y1 = Math.min(box.y, box.y2), y2 = Math.max(box.y, box.y2);
  const inside = app.state.units.filter(u => u.side === app.side && alive(u) > 0).filter(u => {
    const c = center(u.col, u.row, HEX), sx = cam.ox + c.x * cam.zoom, sy = cam.oy + c.y * cam.zoom;
    return sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2;
  }).map(u => u.id);
  setGroup(box.add ? [...new Set([...app.sel.group, ...inside])] : inside);
  if (inside.length) sound.play(inside.length > 1 ? 'group' : 'select');
}
const endPointer = e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (box && dragged && box.x2 !== undefined && app.state) finishBox().then(() => { box = null; });
  else if (!pointers.size) box = null;
  boxEl.hidden = true;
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
    targets: null, // si combatte solo con «Dai battaglia»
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
  if (clicked) {
    if ((e.shiftKey || e.ctrlKey) && clicked.side === app.side) {
      const g = app.sel.group.includes(clicked.id) ? app.sel.group.filter(x => x !== clicked.id) : [...app.sel.group, clicked.id];
      setGroup(g); return;
    }
    app.sel.unitId = clicked.id; app.sel.group = clicked.side === app.side ? [clicked.id] : [];
    sound.play('select');
    if (currentTab !== 'cards' && currentTab !== 'tactics') showTab('unit'); refresh(); return;
  }
  if (u && reach?.some(r => r.col === h.col && r.row === h.row)) {
    send({ type: 'move', unitId: u.id, col: h.col, row: h.row }); return;
  }
  app.sel.unitId = null; app.sel.group = []; refresh();
});

function loop() {
  if (app.terrain && app.state) {
    const { reach, targets } = currentOptions();
    app.effects = app.effects.filter(f => performance.now() - f.start < f.dur);
    drawFrame(ctx, app.terrain, {
      map: app.map, units: app.state.units, active: app.state.active, selectedId: app.sel.unitId, selectedIds: new Set(app.sel.group),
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
  if (e.target.closest('[data-hero-use]')) { sendPrepare({ use: 'hero' }); return; }
  const st = e.target.closest('[data-stack-type]');
  if (st) {
    const ids = app.state.units.filter(u => u.side === (app.side === 'blue' ? 'blue' : 'red') && u.type === st.dataset.stackType && alive(u) > 0).map(u => u.id);
    if (app.side === 'red' || app.side === 'blue') { if (ids.length) setGroup(ids); } else { app.sel.unitId = ids[0] ?? null; refresh(); }
    return;
  }
  const c = e.target.closest('[data-unit]');
  if (c) {
    const own = unit(c.dataset.unit)?.side === app.side;
    if ((e.shiftKey || e.ctrlKey) && own) { const id = c.dataset.unit; setGroup(app.sel.group.includes(id) ? app.sel.group.filter(x => x !== id) : [...app.sel.group, id]); return; }
    app.sel.unitId = c.dataset.unit; app.sel.group = own ? [c.dataset.unit] : []; if (currentTab !== 'cards' && currentTab !== 'tactics') showTab('unit'); refresh(); return; }
  const s = e.target.closest('[data-special]');
  if (s) { app.sel.cardUid = app.sel.cardUid === s.dataset.special ? null : s.dataset.special; refresh(); }
});

// ------------------------------------------------------------------ battaglia campale
function onBattle(r) {
  app.lastBattle = r;
  if (r.attackerSide === app.side) { app.sel.group = []; app.sel.unitId = null; }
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
  if (e.target.id === 'battle-report' || e.target.closest('.br-close')) closeBattleReport();
});
// a battaglia finita, chiuso il rapporto torna il riquadro finale (con «Torna alla mappa»)
function closeBattleReport() {
  if ($('#battle-report').hidden) return;
  $('#battle-report').hidden = true;
  sound.stopBattle();
  if (app.state?.phase === 'ended' && app.victoryShownFor === app.state.code) $('#victory-modal').hidden = false;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeBattleReport(); } });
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
$('#btn-save').onclick = () => {
  const s = app.state, me = s?.heroes?.[app.side];
  const name = s?.campaign ? `Campagna — ${HEROES[me]?.name ?? ''} ${s.campaign.place ?? ''}`.trim() : `Battaglia — ${SCENARIOS[s?.scenario]?.name ?? ''}, turno ${s?.turn ?? 1}`;
  openSaveDialog(socket, token, { defaultName: name, toast });
};
mountSavesList($('#saves-list'), socket, token, { toast });
function goCampaignMap() { location.href = `/campagna.html?campagna=${app.state.campaign.code}`; }
$('#btn-lobby').onclick = () => { if (app.state?.campaign) goCampaignMap(); else location.href = '/'; };
$('#btn-deselect').onclick = () => { app.sel.unitId = null; app.sel.cardUid = null; app.sel.group = []; refresh(); };

// perché ora non si possono dare ordini (null = si può)
function blockReason() {
  const s = app.state;
  if (app.side === 'spectator') return { text: 'Sei spettatore: puoi solo guardare la battaglia.' };
  if (s.phase === 'waiting') return { text: `Gli ordini sono bloccati finché non arriva l'avversario. Condividi il codice <b>${s.code}</b> oppure gioca contro il computer.`, bot: true };
  if (s.phase === 'ended') return { text: `La battaglia è finita: vince l'esercito <b>${SIDE_NAME[s.winner]}</b>.`, map: !!s.campaign };
  if (stageOf() !== 'facing') return { text: flowStatusText(), flow: true };
  if (s.active !== app.side) return { text: `Turno di <b>${SIDE_NAME[s.active]}</b>${s.bot === s.active ? ' (il computer sta giocando…)' : ''}: attendi che finisca.` };
  return null;
}

// avviso in alto sulla mappa + barra degli ordini in basso
function renderMapHud() {
  const s = app.state;
  const st = $('#map-status'), bar = $('#map-orders');
  const block = blockReason();
  const g = groupUnits();
  if (block) {
    st.className = block.flow ? 'mine' : 'blocked';
    st.innerHTML = `<span class="ms-ico">⏳</span><span>${block.text}</span>${block.bot ? '<button class="ms-bot" id="ms-bot">♞ Gioca contro il computer</button>' : ''}${block.map ? '<button class="ms-bot" id="ms-map">⚑ Torna alla mappa</button>' : ''}`;
    const mb = $('#ms-map'); if (mb) mb.onclick = goCampaignMap;
    const b = $('#ms-bot'); if (b) b.onclick = () => socket.emit('game:addBot', res => { if (!res.ok) toast(res.error); });
  } else {
    const fresh = s.units.filter(u => u.side === app.side && alive(u) > 0 && !(u.moved && u.attacked)).length;
    st.className = 'mine';
    st.innerHTML = s.siege ? `<span class="ms-ico">🏰</span><span><b>Turno ${s.turn}: tocca a te!</b> ${s.siege.attacker === app.side
      ? 'Assedio in corso: fai costruire una macchina, va\' all\'<b>assalto delle mura</b> o premi <b>Fine turno</b>.'
      : 'Sei assediato: resta dietro le mura (<b>Fine turno</b>) o tenta una <b>sortita</b>.'}</span>`
    : `<span class="ms-ico">⚔</span><span><b>Turno ${s.turn}: tocca a te!</b> ${g.length ? 'Scegli un ordine qui sotto per i plotoni selezionati.'
      : fresh ? 'Premi <b>Dai battaglia</b> per attaccare con tutto l\'esercito. Se vuoi, prima clicca una pedina per spostarla.'
      : 'Premi <b>Dai battaglia</b> o <b>Fine turno</b>.'}</span>`;
  }
  const foe = !g.length && selUnit() && selUnit().side !== app.side ? selUnit() : null;
  if ((!g.length && !foe) || stageOf() !== 'facing') { bar.hidden = true; return; }
  bar.hidden = false;
  if (foe) {
    bar.innerHTML = `<div class="mo-title"><span class="es-side ${foe.side}">${SIDE_NAME[foe.side]}</span> ${typeName(foe.type)} · ${alive(foe)}/${foe.men.length} uomini</div>
      <div class="mo-note">Plotone nemico. Per attaccare premi «Dai battaglia»: combatte tutto l\'esercito.</div>
      <div class="mo-btns"><button data-mo="clear">✕ Chiudi</button></div>`;
    return;
  }
  const ready = g.filter(u => !u.attacked), movable = g.filter(u => !u.moved);
  const why = (n, verb) => (block ? 'non ora' : n ? '' : `hanno già ${verb}`);
  const hasCmd = g.some(u => u.type === 'comandante');
  const hero = HEROES[s.heroes?.[app.side]];
  const btn = (id, icon, label, n, verb, cls = '') => `<button data-mo="${id}" class="${cls}" ${!block && n ? '' : 'disabled'}><span>${icon} ${label}</span><small>${why(n, verb) || `${n} ${n === 1 ? 'plotone' : 'plotoni'}`}</small></button>`;
  bar.innerHTML = `<div class="mo-title">${g.length === 1 ? `${unitInfo(g[0]).name} · ${alive(g[0])}/${g[0].men.length} uomini` : `${g.length} plotoni selezionati · ${g.reduce((a, u) => a + alive(u), 0)} uomini`}</div>
    <div class="mo-btns">
      <button data-mo="attacca" class="mo-attack" ${block ? 'disabled' : ''} title="Dichiara battaglia con tutto l'esercito"><span>⚔ Dai battaglia</span><small>tutto l'esercito</small></button>
      ${btn('muovi', '➜', 'Avanza', movable.length, 'mosso')}
      ${btn('ritirati', '↩', 'Ritirati', movable.length, 'mosso')}
      <button data-mo="schiera" ${block ? 'disabled' : ''} title="Scegli come disporre i plotoni selezionati"><span>⛉ Schiera</span><small>schieramenti</small></button>
      ${hasCmd && hero ? `<button data-mo="hero" ${!block && !s.heroUsed[app.side] ? '' : 'disabled'} title="${hero.active.text}"><span>✦ ${hero.active.name}</span><small>${s.heroUsed[app.side] ? 'già usata' : 'abilità dell\'eroe'}</small></button>` : ''}
      <button data-mo="clear"><span>✕</span><small>deseleziona</small></button>
    </div>
    ${g.length === 1 && !block && !g[0].moved ? '<div class="mo-note">Clicca un esagono chiaro per spostare questo plotone.</div>' : ''}`;
}
$('#map-orders').addEventListener('click', e => {
  const b = e.target.closest('[data-mo]'); if (!b || b.disabled) return;
  const k = b.dataset.mo;
  if (k === 'clear') { app.sel.group = []; app.sel.unitId = null; refresh(); return; }
  if (k === 'hero') { send({ type: 'hero' }); return; }
  orderTarget = 'group';
  if (k === 'schiera') { document.querySelector('.tab[data-tab="tactics"]').click(); refresh(); document.querySelector('#deploy-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  giveOrder(k);
});

// controlli audio: pulsanti rapidi sulla mappa + pannello nella scheda Battaglia
function renderAudio() {
  const p = sound.prefs;
  $('#btn-music').classList.toggle('off', !p.music); $('#btn-music').title = p.music ? 'Musica: attiva (clic per spegnere)' : 'Musica: spenta';
  $('#btn-sfx').classList.toggle('off', !p.sfx); $('#btn-sfx').textContent = p.sfx ? '🔊' : '🔇'; $('#btn-sfx').title = p.sfx ? 'Effetti sonori: attivi' : 'Effetti sonori: spenti';
  $('#audio-panel').innerHTML = `<h3>Suoni</h3>
    <label class="au-row"><input type="checkbox" id="au-music" ${p.music ? 'checked' : ''}> Musica medievale</label>
    <label class="au-row"><input type="checkbox" id="au-sfx" ${p.sfx ? 'checked' : ''}> Effetti sonori</label>
    <label class="au-row">Volume <input type="range" id="au-vol" min="0" max="1" step="0.05" value="${p.volume}"></label>`;
  $('#au-music').onchange = e => { sound.setMusic(e.target.checked); renderAudio(); };
  $('#au-sfx').onchange = e => { sound.setSfx(e.target.checked); renderAudio(); };
  $('#au-vol').oninput = e => sound.setVolume(+e.target.value);
}
$('#btn-music').onclick = () => { sound.setMusic(!sound.prefs.music); renderAudio(); };
$('#btn-sfx').onclick = () => { sound.setSfx(!sound.prefs.sfx); renderAudio(); if (sound.prefs.sfx) sound.play('select'); };
renderAudio();

// guida «Come si gioca» e tutorial guidato (parte da solo alla prima battaglia di chi non l'ha mai visto)
const tourBattle = () => startBattleTour({ app, cam, onEnd: () => localStorage.setItem('bs-help-seen', '1') });
initHelp({ page: 'battle', replay: () => (isPlayer() && app.state?.phase !== 'ended' ? tourBattle() : startTutorial()) });

// pannello di vittoria/sconfitta (una volta per partita)
function maybeShowVictory() {
  const s = app.state;
  if (s.phase !== 'ended' || app.victoryShownFor === s.code) return;
  app.victoryShownFor = s.code;
  setTimeout(() => {
    const m = $('#victory-modal');
    $('#battle-report').hidden = true; // il riquadro finale non resta nascosto dietro il rapporto
    const defeat = (app.side === 'red' || app.side === 'blue') && app.side !== s.winner;
    m.className = defeat ? 'defeat' : 'win';
    sound.play(defeat ? 'defeat' : 'victory');
    m.querySelector('.vp-panel').innerHTML = victoryHTML(app.state, app.side, { tutorial: app.tutorial });
    m.hidden = false;
  }, app.lastBattle ? 900 : 200);
}
$('#victory-modal').addEventListener('click', e => {
  const b = e.target.closest('[data-vp]');
  if (!b) return;
  $('#victory-modal').hidden = true;
  if (b.dataset.vp === 'report') openBattleReport(app.lastBattle ?? app.state.lastBattle);
  if (b.dataset.vp === 'lobby') location.href = '/';
  if (b.dataset.vp === 'tutorial') location.href = '/?tutorial=1';
  if (b.dataset.vp === 'training') location.href = '/?allenamento=1';
  if (b.dataset.vp === 'rematch') location.href = '/?allenamento=rigioca';
  if (b.dataset.vp === 'campaign') goCampaignMap();
});

function refresh() {
  const s = app.state; if (!s) return;
  renderCardbar({ commander: $('#commander-slot'), troops: $('#troop-cards'), special: $('#special-slots') }, s, app.side, app.sel);
  $('#special-panel').hidden = app.side === 'spectator';
  if (app.sel.cardUid && !s.hands[app.side]?.some(c => c.uid === app.sel.cardUid)) app.sel.cardUid = null;
  renderGameInfo(); renderEnemy(); renderTactics(); renderSelection(); renderArmy(); renderLog(); renderHexInfo(); renderBattleLast(); renderMapHud(); renderFlow(); maybeShowVictory();
  $('#btn-endturn').disabled = !myTurn();
  if (isPlayer() && !app.tourStarted && s.phase !== 'ended' && (app.tutorial || !localStorage.getItem('bs-help-seen'))) { app.tourStarted = true; tourBattle(); }
}

// ------------------------------------------------------------------ tattiche
let orderTarget = 'army'; // 'army' | 'group'
// plotoni a cui va l'ordine: gruppo selezionato oppure tutto l'esercito
const orderUnits = () => (orderTarget === 'group' && groupUnits().length ? groupUnits() : null);
const ready = list => (list ?? app.state.units.filter(u => u.side === app.side && alive(u) > 0)).filter(u => !u.attacked);
// Schieramenti: i plotoni scelti (o tutto l'esercito) si dispongono sul campo
const ROLE_COLOR = { front: '#b8452f', flank: '#c9962e', rear: '#4f9a48', reserve: '#4a74b0', command: '#f7e08a' };
const SAMPLE_ARMY = ['comandante', 'fanteria_leggera', 'fanteria_leggera', 'picchiere', 'spadaccino', 'arciere', 'arciere', 'cavalleria_leggera', 'cavalleria_pesante']
  .map((type, i) => ({ id: 'x' + i, type, men: [1] }));
const formationArt = {};
function formationSVG(id) {
  if (formationArt[id]) return formationArt[id];
  const L = FORMATIONS[id].layout(SAMPLE_ARMY);
  const r0 = Math.min(...L.map(s => s.rank)), r1 = Math.max(...L.map(s => s.rank));
  const f0 = Math.min(...L.map(s => s.file)), f1 = Math.max(...L.map(s => s.file));
  const W = (f1 - f0 + 1) * 9 + 6, H = (r1 - r0 + 1) * 9 + 12;
  const dots = L.map(s => `<circle cx="${(s.file - f0) * 9 + 7.5}" cy="${(s.rank - r0) * 9 + 13.5}" r="3.6" fill="${ROLE_COLOR[s.role]}" stroke="#1c1510" stroke-width=".8"/>`).join('');
  return (formationArt[id] = `<svg viewBox="0 0 ${W} ${H}" class="fm-art"><path d="M${W / 2 - 5},5 L${W / 2},1 L${W / 2 + 5},5" fill="none" stroke="#e2483a" stroke-width="1.2"/>${dots}</svg>`);
}
function renderFormations() {
  const s = app.state;
  const can = myTurn() && app.side !== 'spectator';
  const g = orderUnits();
  const mine = (g ?? s.units.filter(u => u.side === app.side)).filter(u => alive(u) > 0);
  const cur = mine.length ? formationOf(mine).id : null;
  const free = mine.filter(u => !u.attacked && (!u.moved || u.formedTurn === s.turn));
  const who = g ? (g.length === 1 ? 'il plotone selezionato' : `i ${g.length} plotoni selezionati`) : 'tutto l\'esercito';
  $('#deploy-panel').innerHTML = `<h3>Schieramento</h3>
    <p class="muted fm-who">Si schiera ${who}. ${can && !free.length ? 'Hanno già mosso in questo turno.' : 'Schierarsi prende il movimento del turno; nello stesso turno si può cambiare idea.'}</p>
    <div class="fm-legend">${['front', 'flank', 'rear', 'reserve', 'command'].map(r => `<span><i style="background:${ROLE_COLOR[r]}"></i>${ROLE_NAMES[r]}</span>`).join('')}</div>
    ${Object.values(FORMATIONS).map(f => `<button class="tactic-tile btn fm-tile ${cur === f.id ? 'active' : ''}" data-formation="${f.id}" ${can && free.length ? '' : 'disabled'}>
      ${formationSVG(f.id)}<span><b>${f.icon} ${f.name}</b>${cur === f.id ? ' <em class="in-use">in uso</em>' : ''}<small>${f.description}</small>
      <ul class="fm-fx">${f.effects.map(e => `<li>${e}</li>`).join('')}</ul></span></button>`).join('')}`;
}
$('#deploy-panel').addEventListener('click', e => {
  const b = e.target.closest('[data-formation]');
  if (!b || b.disabled) return;
  const list = orderUnits();
  send({ type: 'formation', formation: b.dataset.formation, ...(list ? { unitIds: list.map(u => u.id) } : {}) });
});

function renderTactics() {
  const s = app.state;
  renderFormations();
  const g = groupUnits();
  orderTarget = g.length ? 'group' : 'army';
  const can = myTurn() && app.side !== 'spectator';
  const label = g.length === 1 ? typeName(g[0].type).replace('Fanteria pesante — ', '') : `${g.length} plotoni selezionati`;
  $('#tactics-panel').innerHTML = `<h3>Ordini</h3>
    <div class="seg"><button data-target="army" class="${orderTarget === 'army' ? 'on' : ''}">Tutto l'esercito</button>
      <button data-target="group" class="${orderTarget === 'group' ? 'on' : ''}" ${g.length ? '' : 'disabled'}>${g.length ? label : 'Selezione'}</button></div>
    ${g.length ? '' : '<p class="muted small-tip">Per un gruppo: trascina col tasto sinistro sulla mappa, oppure Maiusc + clic sulle pedine.</p>'}
    ${Object.values(TACTICS).map(t => `<button class="tactic-tile btn ${t.id === 'attacca' ? 'featured' : ''}" data-tactic="${t.id}" ${can && (t.id !== 'attacca' || ready(orderUnits()).length) ? '' : 'disabled'}>
      <span class="ti">${t.icon}</span><span><b>${t.name}</b><small>${t.text}</small></span></button>`).join('')}
    ${can ? '' : `<p class="muted">${s.phase === 'waiting' ? 'Gli ordini si danno quando arriva l\'avversario.' : 'Gli ordini si danno nel proprio turno.'}</p>`}`;
  renderAttackButton();
}
$('#tactics-panel').addEventListener('click', e => {
  const t = e.target.closest('[data-target]');
  if (t && !t.disabled) {
    if (t.dataset.target === 'army') { app.sel.group = []; app.sel.unitId = null; }
    orderTarget = t.dataset.target; refresh(); return;
  }
  const b = e.target.closest('[data-tactic]');
  if (b && !b.disabled) giveOrder(b.dataset.tactic);
});
function giveOrder(tactic) {
  const list = orderUnits();
  send({ type: 'order', tactic, ...(list ? { unitIds: list.map(u => u.id) } : {}) });
}
// pulsante principale: attacca l'esercito nemico (con il gruppo selezionato o con tutti)
function renderAttackButton() {
  const b = $('#btn-attack');
  const s = app.state, st = stageOf(), S = s.siege;
  b.disabled = !myTurn();
  const sub = st === 'deploy' ? 'fase 3: schieramenti' : st === 'prepare' ? 'fase 4: poteri e carte' : ['refuge', 'siegeChoice'].includes(st) ? 'sotto le mura'
    : !isPlayer() ? 'spettatore' : s.phase === 'waiting' ? 'attendi l\'avversario' : s.phase !== 'playing' ? 'battaglia finita'
    : s.active !== app.side ? 'non è il tuo turno' : S ? (app.side === S.attacker ? 'i difensori combattono dalle mura' : 'esce tutto l\'esercito: l\'assedio finisce')
    : 'scegli schieramento, poi potere o carta';
  const label = S && isPlayer() ? (app.side === S.attacker ? '🪜 Assalto alle mura' : '⚔ Sortita generale') : '⚔ Dai battaglia';
  b.classList.toggle('to-map', s.phase === 'ended' && !!s.campaign);
  const lb = $('#btn-lobby'); lb.textContent = s.campaign ? '⚑ Mappa' : 'Lobby'; lb.title = s.campaign ? 'Torna alla mappa della campagna' : 'Torna alla schermata iniziale';
  if (s.phase === 'ended' && s.campaign) { b.disabled = false; b.innerHTML = `⚑ Torna alla mappa <small>${s.campaign.theatre === 'crociata' ? 'la prima crociata' : 'la campagna d\'Italia'}</small>`; return; }
  b.innerHTML = `${label} <small>${sub}</small>`;
}
$('#btn-attack').onclick = () => { if (app.state?.phase === 'ended' && app.state.campaign) return goCampaignMap(); send({ type: 'challenge' }); };

// ------------------------------------------------------------------ battaglia in 5 fasi
const FLOW_STEPS = ['Si fronteggiano', 'Dai battaglia', 'Schieramento', 'Potere o carta', 'Scontro'];
let flowPick = null; // fase 4: { use, cardUid, unitId } in costruzione
let flowFolded = false;
function flowStatusText() {
  const s = app.state, P = s.pending, me = app.side, foe = me === 'red' ? 'blue' : 'red';
  const st = stageOf();
  if (st === 'refuge' || st === 'siegeChoice') {
    const chooser = st === 'refuge' ? (P.challenger === 'red' ? 'blue' : 'red') : P.challenger;
    const what = st === 'refuge' ? 'se combattere in campo aperto o ritirarsi dietro le mura' : 'se assaltare le mura o porre l\'assedio';
    if (isPlayer() && chooser === me) return `<b>${st === 'refuge' ? `${SIDE_NAME[P.challenger]} ti dà battaglia sotto le mura!` : 'Il nemico si è chiuso dietro le mura!'}</b> Scegli nel riquadro sulla mappa.`;
    return `<b>${SIDE_NAME[chooser]}</b>${s.bot === chooser ? ' (computer)' : ''} sceglie ${what}…`;
  }
  const key = st === 'deploy' ? 'deploy' : 'prepare';
  const what = st === 'deploy' ? 'lo schieramento' : 'potere o carta';
  if (!isPlayer()) return `<b>${SIDE_NAME[P.challenger]} ha dato battaglia.</b> I comandanti scelgono ${what}…`;
  if (!P[key][me]) return `<b>${P.assault ? (P.challenger === me ? 'All\'assalto delle mura!' : 'Assalto alle mura!') : P.raid ? (P.challenger === me ? 'La tua cavalleria esce in sortita!' : 'Sortita della cavalleria nemica!') : P.challenger === me ? 'Hai dato battaglia!' : `${SIDE_NAME[P.challenger]} ti dà battaglia!`}</b> Scegli ${what} nel riquadro sulla mappa.`;
  return `Scelta fatta. In attesa di <b>${SIDE_NAME[foe]}</b>${s.bot === foe ? ' (computer)' : ''}…`;
}
function sendPrepare(choice) {
  if (stageOf() !== 'prepare' || !isPlayer() || app.state.pending.prepare[app.side]) { toast('Il potere dell\'eroe e le carte si usano nella fase 4, dopo «Dai battaglia».'); return; }
  socket.emit('action', { type: 'prepare', ...choice }, res => { if (!res.ok) { toast(res.error); sound.play('error'); } else sound.play('move'); });
  flowPick = null;
}
function renderFlow() {
  const s = app.state, el = $('#flow-panel');
  const st = stageOf();
  const stepIdx = s.phase !== 'playing' ? -1 : st === 'deploy' ? 2 : st === 'prepare' ? 3 : st === 'refuge' || st === 'siegeChoice' ? 1 : 0;
  const strip = `<ol class="fl-steps">${FLOW_STEPS.map((t, i) => `<li class="${i === stepIdx ? 'on' : i < stepIdx ? 'done' : ''}"><b>${i + 1}</b>${t}</li>`).join('')}</ol>`;
  $('#flow-strip').innerHTML = s.phase === 'playing' ? strip : '';
  if (s.phase === 'playing' && (st === 'refuge' || st === 'siegeChoice')) return renderWallsChoice(el, st);
  if (s.phase === 'playing' && st === 'facing' && s.siege) return renderSiegePanel(el);
  if (st === 'facing' || s.phase !== 'playing') { el.hidden = true; flowPick = null; return; }
  const P = s.pending, me = app.side, key = st === 'deploy' ? 'deploy' : 'prepare';
  const who = x => `<span class="fl-who ${x}">${SIDE_NAME[x]}${s.bot === x ? ' <em>(computer)</em>' : ''}: ${P[key][x] ? '<b>✓ ha scelto</b>' : '<i>sta scegliendo…</i>'}</span>`;
  const head = `<div class="fl-head"><button class="fl-fold" data-fold title="Riduci o apri il riquadro per vedere il campo">${flowFolded ? '▴ Apri' : '▾ Riduci'}</button><h3>${st === 'deploy' ? '③ Scegli lo schieramento' : '④ Potere dell\'eroe o carta bonus'}</h3>
    <p>${P.assault ? `${SIDE_NAME[P.challenger]} va all'assalto delle mura: i difensori sono già sugli spalti.` : P.raid ? `La cavalleria ${SIDE_NAME[P.challenger]} esce in sortita.` : `${SIDE_NAME[P.challenger]} ha dato battaglia.`} ${st === 'deploy' ? 'Le scelte restano segrete e si rivelano insieme.' : 'Uno solo dei due: il potere dell\'eroe (una volta per battaglia) o una carta della mano. Poi inizia lo scontro.'}</p>
    <div class="fl-status">${who('red')}${who('blue')}</div></div>`;
  let body = '';
  const done = !isPlayer() || P[key][me];
  if (done) body = `<p class="fl-wait">${!isPlayer() ? 'Stai guardando la battaglia.' : st === 'deploy' && P.assault && P.challenger !== me ? '🏰 I tuoi uomini difendono le mura: gli arcieri sugli spalti, la cavalleria resta nel cortile. In attesa dell\'avversario…' : st === 'deploy' && P.raid && P.challenger === me ? '🐎 I cavalieri caricano fuori dalle porte. In attesa dell\'avversario…' : 'Scelta fatta: in attesa dell\'avversario…'}</p>`;
  else if (st === 'deploy') {
    body = `<div class="fl-grid">${Object.values(FORMATIONS).map(f => `<button class="fl-opt" data-deploy="${f.id}">${formationSVG(f.id)}<b>${f.icon} ${f.name}</b><small title="${f.description} ${f.effects.join(' · ')}">${f.effects.join(' · ')}</small></button>`).join('')}
      <button class="fl-opt keep" data-deploy="keep"><span class="fl-keep">⟲</span><b>Resta come sei</b><small>Mantieni la disposizione attuale${(() => { const f = formationOf(s.units.filter(u => u.side === me && alive(u) > 0)); return ` (${f.name.toLowerCase()})`; })()}</small></button></div>`;
  } else {
    const heroId = s.heroes?.[me], h = HEROES[heroId];
    const cmd = s.units.find(u => u.side === me && u.type === 'comandante');
    const heroOk = h && !s.heroUsed[me] && cmd && alive(cmd) > 0;
    const hand = s.hands[me] ?? [];
    const pick = flowPick ?? {};
    const card = pick.use === 'card' ? hand.find(c => c.uid === pick.cardUid) : null;
    const sc = card && SPECIAL_CARDS[card.card];
    const eligible = sc?.target === 'unit' ? s.units.filter(u => u.side === me && u.type !== 'comandante' && (alive(u) > 0 || sc.id === 'cerusico')
      && (!sc.cavalryOnly || typeInfo(u.type).mounted) && (!sc.archerOnly || u.type === 'arciere')) : [];
    const ready = pick.use === 'hero' || pick.use === 'none' || (card && (sc.target === 'army' || pick.unitId));
    body = `<div class="fl-grid prep">
      <button class="fl-opt hero ${pick.use === 'hero' ? 'sel' : ''}" data-prep="hero" ${heroOk ? '' : 'disabled'}><span class="fl-ico">✦</span><b>${h ? h.active.name : 'Potere dell\'eroe'}</b><small>${!h ? '' : s.heroUsed[me] ? 'Già usato in questa battaglia: si usa una volta sola.' : h.active.text}</small></button>
      ${hand.map(c => { const x = SPECIAL_CARDS[c.card]; return `<button class="fl-opt ${pick.cardUid === c.uid ? 'sel' : ''}" data-prep="card" data-card="${c.uid}"><span class="fl-ico">${x.icon}</span><b>${x.name}</b><small>${x.text}</small></button>`; }).join('')}
      <button class="fl-opt keep ${pick.use === 'none' ? 'sel' : ''}" data-prep="none"><span class="fl-ico">—</span><b>Nessuno</b><small>Si combatte così, tenendo potere e carte per dopo.</small></button></div>
      ${sc?.target === 'unit' ? `<div class="fl-units"><span>Su quale plotone?</span>${eligible.length ? eligible.map(u => `<button class="${pick.unitId === u.id ? 'sel' : ''}" data-prep-unit="${u.id}">${troopIconSVG(u.type, 18)} ${typeName(u.type).replace('Fanteria pesante — ', '')} <small>${alive(u)}/${u.men.length}</small></button>`).join('') : '<i>nessun plotone adatto</i>'}</div>` : ''}
      <div class="fl-confirm"><button class="primary" data-prep-go ${ready ? '' : 'disabled'}>⚔ Conferma e combatti</button></div>`;
  }
  el.innerHTML = (P.assault ? '<div class="ss-slot"></div>' : '') + head + body;
  mountScene(el, !(P.assault && s.siege) ? null : siegeScene({ built: s.siege.built, breach: s.siege.breach, hungry: s.siege.turns > s.siege.provisions, assault: true, attacker: s.siege.attacker, defender: s.siege.defender },
    'All\'assalto delle mura!', 'fanti e arcieri: Assalta contro Difendi'));
  el.classList.toggle('folded', flowFolded);
  el.hidden = false;
}
// scena animata in testa al riquadro: si ridisegna solo se cambia qualcosa (le animazioni non ripartono)
function siegeScene(opts, title, sub) {
  const key = JSON.stringify([opts, title, sub]);
  if (app.siegeSceneKey !== key || !app.siegeSceneNode) {
    const d = document.createElement('div');
    d.className = 'siege-scene';
    d.innerHTML = siegeSceneSVG({ ...opts, uid: 'fp' }) + `<div class="ss-title">${title}<small>${sub}</small></div>`;
    app.siegeSceneKey = key; app.siegeSceneNode = d;
  }
  return app.siegeSceneNode;
}
// la scena diventa la testata del riquadro stesso: un solo pannello
function mountScene(el, node) {
  const ph = el.querySelector('.ss-slot');
  if (ph) node ? ph.replaceWith(node) : ph.remove();
  el.classList.toggle('siege-mode', !!el.querySelector('.siege-scene'));
}

// sotto le mura: il difensore sceglie campo o mura, poi l'attaccante assalto o assedio
function renderWallsChoice(el, st) {
  const s = app.state, P = s.pending, me = app.side;
  const chooser = st === 'refuge' ? (P.challenger === 'red' ? 'blue' : 'red') : P.challenger;
  const mine = isPlayer() && chooser === me;
  const head = `<div class="fl-head"><h3 class="fl-dup">${st === 'refuge' ? '🏰 Battaglia sotto le mura' : '🏰 Il nemico è dietro le mura'}</h3>
    <p>${st === 'refuge' ? `${SIDE_NAME[P.challenger]} dà battaglia. ${SIDE_NAME[chooser]} può uscire in campo aperto o chiudersi dietro le mura.` : `${SIDE_NAME[chooser]} sceglie: assaltare subito le mura o cingerle d'assedio.`}</p>
    <div class="fl-status"><span class="fl-who ${chooser}">${SIDE_NAME[chooser]}${s.bot === chooser ? ' <em>(computer)</em>' : ''}: <i>sta scegliendo…</i></span></div></div>`;
  const opt = (data, ico, title, text) => `<button class="fl-opt" ${data}><span class="fl-ico">${ico}</span><b>${title}</b><small>${text}</small></button>`;
  const defMen = s.units.filter(u => u.side === (P.challenger === 'red' ? 'blue' : 'red')).reduce((a, u) => a + alive(u), 0);
  const prov = daysText(provisionDays(s.scenario, s.campaign?.citySize, defMen));
  const chest = s.campaign ? 'pagate con l\'oro del tuo esercito' : `cassa di guerra: ${SIEGE_RULES.warChest} fiorini`;
  const body = !mine ? `<p class="fl-wait">${isPlayer() ? 'In attesa della scelta dell\'avversario…' : 'Stai guardando la battaglia.'}</p>`
    : st === 'refuge' ? `<div class="fl-grid walls">
      ${opt('data-refuge="field"', '⚔', 'Combatti in campo aperto', 'Si prosegue con schieramento, poteri e carte, come in ogni battaglia.')}
      ${opt('data-refuge="walls"', '🏰', 'Ritirati dietro le mura', `Sulle mura combattono solo fanti e arcieri: +${wallsAC(s.scenario)} alla CA, arcieri +${WALLS.archersHit} al colpire; il nemico sale solo pochi plotoni alla volta e i tuoi feriti guariscono finché ci sono viveri. La cavalleria può fare sortite. Viveri per ${prov}.`)}</div>`
    : `<div class="fl-grid walls">
      ${opt('data-siege="assault"', '🪜', 'Assalto alle mura', `Subito, con le sole scale: salgono solo ${assaultFrontage(s.scenario, s.campaign?.citySize, s.siege)} plotoni di fanti (più ${FRONTAGE.archers} di arcieri), ${WALLS.climb} al colpire nel primo scontro e ${WALLS.climbLater} nei successivi, arcieri ${WALLS.archersUp}. I difensori hanno le mura (+${wallsAC(s.scenario)} CA) e il tiro dall'alto.`)}
      ${opt('data-siege="siege"', '⛺', 'Assedio', `I difensori hanno viveri per ${prov}, poi la fame li consuma e alla fine si arrendono. Le macchine costano care (${chest}) e il campo vuole vettovaglie: circa ${campCostOf(s.units.filter(u => u.side === me).reduce((a, u) => a + alive(u), 0))} fiorini a turno. Un turno = ${SIEGE_RULES.daysPerTurn} giorni; attento alla dissenteria nel campo.`)}</div>`;
  el.innerHTML = '<div class="ss-slot"></div>' + head + body;
  mountScene(el, siegeScene({ attacker: P.challenger, defender: P.challenger === 'red' ? 'blue' : 'red', assault: st === 'siegeChoice' },
    st === 'refuge' ? 'Sotto le mura' : 'Assalto o assedio?', st === 'refuge' ? 'campo aperto o dietro le mura' : 'il nemico si è chiuso nella fortezza'));
  el.classList.remove('folded');
  el.hidden = false;
}

// riquadro dell'assedio in corso: stato, macchine, e le mosse possibili nel proprio turno
let siegeFolded = false;
function renderSiegePanel(el) {
  const s = app.state, S = s.siege, me = app.side;
  const myT = myTurn();
  const D = SIEGE_RULES.daysPerTurn, day = S.turns * D, left = S.days - day;
  const food = left > 0 ? `🍞 viveri per ${daysText(left)}` : `☠ fame da ${Math.max(D, -left)} giorni (resa dopo ${SIEGE_RULES.surrenderAfter * D})`;
  const engines = ENGINE_IDS.map(id => {
    const E = ENGINES[id], ready = S.built.includes(id), wip = S.building?.engine === id;
    const state = ready ? '<b>✓ pronta</b>' : wip ? `<i>in costruzione, ${S.building.left * D} giorni</i>` : `💰 ${E.cost} fiorini · ${E.turns * D} giorni`;
    const can = myT && me === S.attacker && !ready && (wip || (!S.building && S.gold >= E.cost));
    return `<button class="fl-opt engine ${ready ? 'ready' : wip ? 'wip' : ''}" data-build="${id}" ${can ? '' : 'disabled'} title="${E.text}"><span class="fl-ico">${E.icon}</span><b>${E.name}</b><small>${state} · ${E.text}</small></button>`;
  }).join('');
  const riders = s.units.some(u => u.side === me && alive(u) > 0 && ['cavalleria_leggera', 'cavalleria_pesante'].includes(u.type));
  let actions = '';
  const front = assaultFrontage(s.scenario, s.campaign?.citySize, S);
  const camp = campCostOf(s.units.filter(u => u.side === S.attacker).reduce((a, u) => a + alive(u), 0));
  if (myT && me === S.attacker) actions = `<div class="fl-confirm siege"><span>${S.building ? 'I carpentieri lavorano: «Fine turno» per continuare.' : 'Scegli una macchina da costruire (passa il turno) oppure:'} All'assalto salgono ${front} plotoni di fanti e ${FRONTAGE.archers} di arcieri.</span><button class="primary" data-siege-go="assault">🪜 Assalto alle mura</button><button data-siege-go="lift" title="Rinunci: levi il campo e la piazzaforte resta al nemico (le macchine restano lì)">🏳 Togli l'assedio</button></div>`;
  else if (myT && me === S.defender) actions = `<div class="fl-confirm siege"><span>Resta dietro le mura con «Fine turno», oppure:</span>
    <button data-siege-go="raid" ${riders ? '' : 'disabled title="Non hai cavalleria"'}>🐎 Sortita della cavalleria</button><button class="primary" data-siege-go="sortie">⚔ Sortita generale</button></div>`;
  el.innerHTML = `<div class="ss-slot"></div><div class="fl-head"><button class="fl-fold" data-siege-fold>${siegeFolded ? '▴ Apri' : '▾ Riduci'}</button><h3 class="fl-dup">🏰 Assedio · giorno ${day}</h3>
    <p>${SIDE_NAME[S.attacker]} assedia, ${SIDE_NAME[S.defender]} difende le mura${S.breach ? ' · <b>breccia aperta!</b>' : ''}. Macchine pronte: ${S.built.length ? S.built.map(e => ENGINES[e].name.toLowerCase()).join(', ') : 'nessuna'}.</p>
    <div class="fl-status"><span class="fl-who ${S.defender}">${food}</span><span class="fl-who ${S.attacker}">💰 ${s.campaign ? 'oro' : 'cassa di guerra'}: ${S.gold} fiorini · vettovaglie ${camp} a turno</span>${S.bombarded ? `<span class="fl-who ${S.defender}">🪨 uccisi dal bombardamento: ${S.bombarded}</span>` : ''}${S.starved ? `<span class="fl-who ${S.defender}">☠ morti di fame: ${S.starved}</span>` : ''}${S.sick ? `<span class="fl-who ${S.attacker}">🤢 morti di dissenteria: ${S.sick}</span>` : ''}${S.deserted ? `<span class="fl-who ${S.attacker}">🏃 disertori: ${S.deserted}</span>` : ''}</div></div>
    <div class="fl-grid">${engines}</div>${actions}`;
  mountScene(el, siegeScene({ built: S.built, building: S.building?.engine ?? null, breach: S.breach, hungry: left <= 0, attacker: S.attacker, defender: S.defender },
    `Assedio · giorno ${day}`, left > 0 ? `viveri per ${daysText(left)}` : 'la fame stringe gli assediati'));
  el.classList.toggle('folded', siegeFolded);
  el.hidden = false;
}

$('#flow-panel').addEventListener('click', e => {
  if (e.target.closest('[data-fold]')) { flowFolded = !flowFolded; renderFlow(); return; }
  if (e.target.closest('[data-siege-fold]')) { siegeFolded = !siegeFolded; renderFlow(); return; }
  const act = (a) => socket.emit('action', a, res => { if (!res.ok) { toast(res.error); sound.play('error'); } else sound.play('move'); });
  const rf = e.target.closest('[data-refuge]'); if (rf) return act({ type: 'refuge', choice: rf.dataset.refuge });
  const sg = e.target.closest('[data-siege]'); if (sg) return act({ type: 'siege', choice: sg.dataset.siege });
  const bd = e.target.closest('[data-build]'); if (bd && !bd.disabled) return act({ type: 'build', engine: bd.dataset.build });
  const go = e.target.closest('[data-siege-go]');
  if (go && !go.disabled) return act({ type: go.dataset.siegeGo === 'raid' ? 'raid' : go.dataset.siegeGo === 'lift' ? 'lift' : 'challenge' });
  const d = e.target.closest('[data-deploy]');
  if (d) { socket.emit('action', { type: 'deploy', formation: d.dataset.deploy }, res => { if (!res.ok) toast(res.error); else sound.play('move'); }); return; }
  const p = e.target.closest('[data-prep]');
  if (p && !p.disabled) { flowPick = p.dataset.prep === 'card' ? { use: 'card', cardUid: p.dataset.card } : { use: p.dataset.prep }; renderFlow(); return; }
  const u = e.target.closest('[data-prep-unit]');
  if (u) { flowPick = { ...flowPick, unitId: u.dataset.prepUnit }; renderFlow(); return; }
  if (e.target.closest('[data-prep-go]') && flowPick) sendPrepare(flowPick);
});

// riepilogo dell'eroe avversario e del suo esercito (in alto a destra)
const enemyArt = {};
function renderEnemy() {
  const s = app.state, el = $('#enemy-summary');
  const foe = app.side === 'blue' ? 'red' : 'blue';
  const heroId = s.heroes?.[foe];
  const us = s.units.filter(u => u.side === foe);
  if (!heroId || !s.players[foe]) { el.innerHTML = `<div class="es-empty">Avversario<br><span>in attesa…</span></div>`; return; }
  const h = HEROES[heroId], cmd = us.find(u => u.type === 'comandante');
  const men = us.reduce((a, u) => a + alive(u), 0), tot = us.reduce((a, u) => a + u.men.length, 0);
  const types = {};
  for (const u of us) if (u.type !== 'comandante') { const t = (types[u.type] ??= { p: 0, a: 0, m: 0 }); t.m += u.men.length; t.a += alive(u); if (alive(u)) t.p++; }
  enemyArt[heroId] ??= heroArtSVG(heroId, 'es' + heroId);
  el.style.setProperty('--hc-bg1', h.palette.bg1); el.style.setProperty('--hc-bg2', h.palette.bg2);
  el.innerHTML = `<div class="es-portrait" data-show-hero="${heroId}" title="Vedi la carta di ${h.name}">${enemyArt[heroId]}</div>
    <div class="es-body">
      <div class="es-who"><span class="es-side ${foe}">${SIDE_NAME[foe]}</span> ${s.players[foe].name}${s.bot === foe ? ' <em>(computer)</em>' : ''}${s.training && DIFFICULTIES[s.training.difficulty] ? ` <span class="es-diff" title="${DIFFICULTIES[s.training.difficulty].description}">${DIFFICULTIES[s.training.difficulty].icon} ${DIFFICULTIES[s.training.difficulty].name}</span>` : ''}</div>
      <div class="es-name">${h.name}</div>
      <div class="es-stats"><span title="Classe armatura">🛡 ${h.stats.armorClass}</span><span title="Danno">⚔ ${h.stats.damage}</span>
        <span title="Scorta">👥 ${cmd ? alive(cmd) : 0}/${cmd?.men.length ?? 0}</span>
        <span class="es-ab ${s.heroUsed[foe] ? 'used' : ''}" title="${h.active.name}: ${h.active.text}">✦ ${s.heroUsed[foe] ? 'abilità usata' : h.active.name}</span></div>
      <div class="es-army"><div class="es-bar"><i style="width:${(100 * men) / tot}%"></i></div><b>${men}</b>/${tot} uomini</div>
      <div class="es-types">${Object.entries(types).map(([t, x]) => `<span class="${x.p ? '' : 'gone'}" title="${typeName(t)}: ${x.p} plotoni, ${x.a}/${x.m} uomini">${troopIconSVG(t, 20)}<b>${x.p}</b><small>${x.a}</small></span>`).join('')}</div>
    </div>`;
  el.querySelector('[data-show-hero]').onclick = () => showHero(heroId);
}

function renderGameInfo() {
  const s = app.state;
  const p = side => s.players[side] ? `<span class="dot ${s.players[side].connected ? 'on' : ''}"></span>${s.players[side].name}` : '<span class="muted">in attesa…</span>';
  let banner;
  if (s.phase === 'waiting') banner = `<div class="turn-banner theirs">In attesa dell'avversario — condividi il codice</div>
    ${app.side !== 'spectator' ? '<button id="btn-bot" class="bot-cta">♞ Gioca contro il computer</button>' : ''}`;
  else if (s.phase === 'ended') banner = `<div class="turn-banner mine">Vittoria: esercito ${SIDE_NAME[s.winner]}!</div>`;
  else banner = `<div class="turn-banner ${myTurn() ? 'mine' : 'theirs'}">Turno ${s.turn} · ${myTurn() ? 'Tocca a te!' : `Muove ${SIDE_NAME[s.active]}`}</div>`;
  $('#game-info').innerHTML = `<h3>${SCENARIOS[s.scenario].name}</h3>
    <dl class="kv">${s.training ? `<dt>Modalità</dt><dd>⚒ Allenamento · ${DIFFICULTIES[s.training.difficulty]?.name ?? ''}</dd>` : ''}<dt>Codice</dt><dd><span class="code">${s.code}</span></dd>
    <dt class="side-red">Rosso</dt><dd>${p('red')}</dd><dt class="side-blue">Blu</dt><dd>${p('blue')}</dd>
    <dt>Tu sei</dt><dd class="side-${app.side}">${SIDE_NAME[app.side]}</dd>
    ${['red', 'blue'].filter(x => s.heroes?.[x]).map(x => `<dt class="side-${x}">Eroe</dt><dd><a href="#" data-show-hero="${s.heroes[x]}">${HEROES[s.heroes[x]].name}</a>${s.heroUsed[x] ? ' <span class="muted">(abilità usata)</span>' : ''}</dd>`).join('')}
    </dl>`;
  $('#turn-plaque').innerHTML = banner;
  const bot = $('#btn-bot');
  if (bot) bot.onclick = () => socket.emit('game:addBot', res => { if (!res.ok) toast(res.error); });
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
    if (u.side === app.side && myTurn()) html += `<p class="muted">Clicca un esagono chiaro per spostare il plotone.</p>`;
  }
  let cp = '';
  if (card) {
    const sc = SPECIAL_CARDS[card.card];
    cp = `<h3>Carta scelta</h3><b>${sc.icon} ${sc.name}</b><p>${sc.text}</p>
      <p class="muted">Le carte si giocano in battaglia: dopo «Dai battaglia» e la scelta dello schieramento, nella fase <b>Potere o carta</b> (una per battaglia).</p>`;
  }
  $('#card-play').innerHTML = cp; $('#card-play').hidden = !card;
  $('#cards-badge').textContent = app.state.hands[app.side]?.length ?? '';
  if (!u) html += '<p class="muted">Seleziona un plotone sulla mappa o dalla sua carta in alto.</p>';
  el.innerHTML = html;
  const b = $('#btn-play-card');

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
