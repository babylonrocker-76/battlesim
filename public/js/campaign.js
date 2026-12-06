// Mappa della campagna: zoom, trascinamento, marcia degli eserciti dei condottieri,
// contatto col nemico -> battaglia tattica con gli eserciti schierati.
import { center, pixelToHex, distance } from '/shared/hex.js';
import { HEROES, HERO_IDS } from '/shared/heroes.js';
import { generateCampaignMap, campaignReach, pathTo, movePointsFor, campaignTerrainInfo, battleScenarioFor, WORLD_W, WORLD_H } from '/shared/campaignMap.js';
import { SCENARIOS } from '/shared/scenarios.js';
import { renderCampaign, CHEX, hexPath, MAP_VERSION } from './campaignRenderer.js';
import { loadMap, saveMap } from './mapCache.js';
import { heroArtSVG } from './heroArt.js';
import { sound } from './audio.js';
import { ECONOMY, RECRUITABLE, maxHp, fullMen, refillCost, newPlatoonCost } from '/shared/economy.js';
import { typeInfo, typeName } from '/shared/troops.js';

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

const map = generateCampaignMap();
const app = { state: null, hero: null, hover: null, target: null, anim: new Map(), terrain: null };
window.bsCampaign = app;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600);
}
const unlockAudio = () => sound.unlock();
addEventListener('pointerdown', unlockAudio, { once: true });

// ------------------------------------------------------------------ camera
const canvas = $('#cmap'), ctx = canvas.getContext('2d');
const mapW = WORLD_W * S, mapH = WORLD_H * S;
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
  if (b.dataset.z === 'me' && myArmy()) centerOn(myArmy().col, myArmy().row, Math.max(cam.zoom, 1.1));
});

// ------------------------------------------------------------------ stato e regole lato client
const myArmy = () => app.state?.armies.find(a => a.hero === app.hero);
const armyAt = (col, row) => app.state?.armies.find(a => a.col === col && a.row === row);
function myReach() {
  const me = myArmy();
  if (!me || me.status !== 'ready' || me.mp <= 0 || me.done) return null;
  const others = app.state.armies.filter(o => o !== me && o.status !== 'routed');
  return campaignReach(map, me, me.mp, others);
}
// nemici attaccabili oggi: adiacenti a un esagono raggiungibile
function attackable(reach) {
  if (!reach) return new Set();
  const me = myArmy();
  return new Set(app.state.armies.filter(o => o !== me && o.status === 'ready').filter(o =>
    [...reach.values()].some(n => distance(n, o) === 1)).map(o => o.hero));
}
function approachPath(reach, foe) {
  let best = null;
  for (const n of reach.values()) if (distance(n, foe) === 1 && (!best || n.cost < best.cost)) best = n;
  return best ? [...pathTo(reach, best.col, best.row), { col: foe.col, row: foe.row }] : null;
}

function eventHex(e) {
  const p = local(e);
  const h = pixelToHex((p.x - cam.ox) / cam.zoom / S, (p.y - cam.oy) / cam.zoom / S, 1);
  return h.col < 0 || h.row < 0 || h.col >= map.cols || h.row >= map.rows ? null : h;
}
const cityAt = (col, row) => map.cities.find(c => c.col === col && c.row === row);
const heroName = id => HEROES[id]?.name ?? '—';

canvas.addEventListener('mousemove', e => {
  const h = eventHex(e);
  app.hover = h;
  const tip = $('#map-tooltip');
  if (!h || pointers.size) { tip.hidden = true; return; }
  const i = h.row * map.cols + h.col, t = campaignTerrainInfo(map.terrain[i]);
  const c = cityAt(h.col, h.row), a = armyAt(h.col, h.row);
  const reach = myReach(), n = reach?.get(`${h.col},${h.row}`);
  const owner = c && app.state?.owners[c.id];
  const parts = [c ? `<b>${c.name}</b> (${c.kind === 'castle' ? 'castello' : 'città'}${owner ? ` di ${heroName(owner)}` : ', libera'})` : t.name];
  if (map.river[i]) parts.push(map.road[i] ? 'ponte' : 'fiume');
  if (map.road[i]) parts.push('strada');
  if (a) parts.push(`⚑ <b>${heroName(a.hero)}</b>${a.human ? ` (${a.player})` : ' (computer)'}${a.status === 'routed' ? ' · in riordino' : a.status === 'battle' ? ' · in battaglia' : ''}`);
  if (n && n.cost > 0) parts.push(`marcia: ${n.cost % 1 ? n.cost.toFixed(1) : n.cost} punti`);
  else if (a && attackable(reach).has(a.hero)) parts.push('<span style="color:#ff9c86">⚔ clic per attaccare</span>');
  tip.innerHTML = parts.join(' · ');
  const r = $('#mapwrap').getBoundingClientRect();
  tip.style.left = `${e.clientX - r.left + 14}px`; tip.style.top = `${e.clientY - r.top + 14}px`; tip.hidden = false;
  canvas.classList.toggle('can-move', !!(n && n.cost > 0));
  canvas.classList.toggle('can-attack', !!(a && attackable(reach).has(a.hero)));
});
canvas.addEventListener('mouseleave', () => { app.hover = null; $('#map-tooltip').hidden = true; });

canvas.addEventListener('click', e => {
  if (dragged) { dragged = false; return; }
  const h = eventHex(e); if (!h || !app.state) return;
  $('#c-target').hidden = true; app.target = null;
  const reach = myReach(), a = armyAt(h.col, h.row);
  if (a && a.hero !== app.hero) { showTarget(a, e, attackable(reach).has(a.hero)); return; }
  const n = reach?.get(`${h.col},${h.row}`);
  if (n && n.cost > 0) march(h.col, h.row);
});

function march(col, row) {
  socket.emit('campaign:move', { col, row }, res => {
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
    : myArmy()?.status !== 'ready' ? 'Il tuo esercito non può muovere ora.' : !canAttack ? 'Troppo lontano per oggi: avvicinati.' : '';
  box.innerHTML = `<div class="c-hero"><div class="portrait">${heroArtSVG(a.hero, 'tg' + a.hero)}</div>
    <div><h4>${h.name}</h4><div class="sub">${a.human ? `guidato da ${a.player}` : 'guidato dal computer'} · ${owned} ${owned === 1 ? 'città' : 'città'}</div>
    <div class="sub">${a.wins} vittorie · ${a.losses} sconfitte</div></div></div>
    ${why ? `<div class="c-status">${why}</div>` : `<div class="c-status">Battaglia: <b>${SCENARIOS[scenarioPreview(a)]?.name ?? ''}</b></div>`}
    <div class="ct-btns">${canAttack ? '<button class="ct-attack" data-ct="attack">⚔ Attacca</button>' : ''}<button data-ct="close">Chiudi</button></div>`;
  const r = $('#mapwrap').getBoundingClientRect();
  box.style.left = `${Math.min(r.width - 250, e.clientX - r.left + 12)}px`; box.style.top = `${Math.min(r.height - 170, e.clientY - r.top + 12)}px`;
  box.hidden = false;
}
const scenarioPreview = a => battleScenarioFor(map, a.col, a.row);
$('#c-target').addEventListener('click', e => {
  const b = e.target.closest('[data-ct]'); if (!b) return;
  const foe = app.state.armies.find(x => x.hero === app.target);
  $('#c-target').hidden = true;
  if (b.dataset.ct === 'attack' && foe) march(foe.col, foe.row);
});

const endDay = () => socket.emit('campaign:endDay', {}, res => {
  if (!res.ok) { toast(res.error); return; }
  sound.play('endTurn');
  if (!res.next) toast('In attesa degli altri condottieri…');
});
$('#c-endday').onclick = endDay;
$('#c-endday-map').onclick = endDay;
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
  const an = app.anim.get(a.hero);
  if (an) {
    const k = (performance.now() - an.start) / an.dur;
    if (k < 1 && an.path.length > 1) {
      const f = k * (an.path.length - 1), i = Math.floor(f), t = f - i;
      const p = center(an.path[i].col, an.path[i].row, S), q = center(an.path[i + 1].col, an.path[i + 1].row, S);
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, moving: true };
    }
    app.anim.delete(a.hero);
  }
  return center(a.col, a.row, S);
}

function drawArmy(a, me) {
  const p = armyPos(a), h = HEROES[a.hero], R = S * 0.78;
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
  ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.clip();
  if (img) { if (a.status === 'routed') ctx.filter = 'grayscale(.8)'; ctx.drawImage(img, 70, 38, 160, 160, p.x - R * 1.1, p.y - R * 1.1, R * 2.2, R * 2.2); ctx.filter = 'none'; }
  else { ctx.fillStyle = h.palette.bg2; ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#1a1008'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, R + 1.6, 0, Math.PI * 2); ctx.stroke();
  // nome sotto
  const label = a.human ? a.player : h.name.split(' ').at(-1);
  ctx.font = `600 ${S * 0.42}px Cinzel, Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = a.human ? 'rgba(122,42,29,0.92)' : 'rgba(28,21,16,0.88)'; ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(p.x - tw / 2, p.y + R + 3, tw, S * 0.56, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f5e7bd'; ctx.fillText(label, p.x, p.y + R + 3 + S * 0.29);
  if (a.status === 'battle') { ctx.font = `${S * 0.9}px serif`; ctx.fillText('⚔', p.x, p.y - R - S * 0.35); }
  if (a.status === 'routed') { ctx.font = `600 ${S * 0.34}px Georgia`; ctx.fillStyle = '#ffe08a'; ctx.fillText(`riordino ${a.routedDays}g`, p.x, p.y - R - S * 0.2); }
  ctx.restore();
}

function drawFlag(c, hero) {
  const p = center(c.col, c.row, S), h = HEROES[hero];
  const x = p.x - S * 0.55, y = p.y - S * 0.35;
  ctx.strokeStyle = '#2a1a08'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - S * 0.8); ctx.stroke();
  ctx.fillStyle = h.palette.bg2; ctx.strokeStyle = h.palette.accent; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, y - S * 0.8); ctx.lineTo(x - S * 0.5, y - S * 0.68); ctx.lineTo(x, y - S * 0.52); ctx.closePath(); ctx.fill(); ctx.stroke();
}

function loop() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0f0b07'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (app.terrain) {
    const k = cam.dpr * cam.zoom;
    ctx.setTransform(k, 0, 0, k, cam.dpr * cam.ox, cam.dpr * cam.oy);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(app.terrain, 0, 0);
    if (app.state) {
      for (const [id, hero] of Object.entries(app.state.owners)) { const c = map.cities.find(x => x.id === id); if (c) drawFlag(c, hero); }
      const reach = myReach();
      if (reach) {
        ctx.fillStyle = 'rgba(255,245,200,0.16)'; ctx.strokeStyle = 'rgba(255,240,190,0.35)'; ctx.lineWidth = 1;
        for (const n of reach.values()) { if (!n.cost) continue; const p = center(n.col, n.row, S); hexPath(ctx, p.x, p.y, S * 0.94); ctx.fill(); ctx.stroke(); }
        // percorso verso l'esagono sotto il mouse
        const h = app.hover;
        let path = null;
        if (h) {
          const foe = armyAt(h.col, h.row);
          if (foe && attackable(reach).has(foe.hero)) path = approachPath(reach, foe);
          else if (reach.get(`${h.col},${h.row}`)?.cost > 0) path = pathTo(reach, h.col, h.row);
        }
        if (path?.length > 1) {
          const atk = !!armyAt(path.at(-1).col, path.at(-1).row);
          ctx.strokeStyle = atk ? 'rgba(255,90,60,0.95)' : 'rgba(255,226,122,0.95)'; ctx.lineWidth = 3.5; ctx.setLineDash([8, 6]); ctx.lineCap = 'round';
          ctx.beginPath(); path.forEach((n, i) => { const p = center(n.col, n.row, S); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); ctx.setLineDash([]);
        }
        for (const o of app.state.armies) if (attackable(reach).has(o.hero)) {
          const p = center(o.col, o.row, S);
          ctx.strokeStyle = 'rgba(255,64,64,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, S * 1.08, 0, Math.PI * 2); ctx.stroke();
        }
      }
      if (app.hover) { const p = center(app.hover.col, app.hover.row, S); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5; hexPath(ctx, p.x, p.y, S * 0.97); ctx.stroke(); }
      const armies = [...app.state.armies].sort((a, b) => a.row - b.row);
      for (const a of armies) drawArmy(a, a.hero === app.hero);
    }
  }
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------ pannello
const portrait = (id, cls = 'portrait') => `<div class="${cls}">${heroArtSVG(id, cls + id)}</div>`;
function renderSide() {
  const s = app.state, me = myArmy();
  const owned = id => Object.values(s.owners).filter(x => x === id).length;
  $('#c-plaque').innerHTML = `<div class="cp-title">Campagna d'Italia</div><div class="cp-date">${s.date} · giorno ${s.day}</div>
    <div class="cp-code">Codice per far entrare un amico: <b>${s.code}</b></div>`;
  if (me) {
    const h = HEROES[me.hero], max = movePointsFor(me.hero);
    const st = me.status === 'battle' ? `<div class="c-status battle">⚔ In battaglia ${s.battles[me.battle]?.place ?? ''}. <a href="/?partita=${me.battle}">Vai al campo</a></div>`
      : me.status === 'routed' ? `<div class="c-status routed">Le tue genti si riordinano: ancora ${me.routedDays} ${me.routedDays === 1 ? 'giorno' : 'giorni'}.</div>`
      : me.done ? '<div class="c-status">Hai concluso la giornata: attendi gli altri condottieri.</div>'
      : me.mp > 0 ? '<div class="c-status">Clic su un esagono illuminato per marciare, o su un nemico cerchiato di rosso per attaccarlo.</div>'
      : '<div class="c-status">Marcia conclusa per oggi: premi <b>Fine giornata</b>.</div>';
    $('#c-me').innerHTML = `<h3>Il tuo esercito</h3><div class="c-hero">${portrait(me.hero)}<div><div class="name">${h.name}</div>
      <div class="sub">${h.company} · ${owned(me.hero)} città</div><div class="sub">${me.wins} vittorie · ${me.losses} sconfitte</div></div></div>
      <div class="c-gold">💰 <b>${me.gold}</b> fiorini <span>+${me.income} al giorno dalle tue città</span></div>
      ${payHTML(me, s)}
      <div class="c-mp"><small><span>Marcia di oggi</span><span>${(+me.mp.toFixed(1))} / ${max}</span></small><div class="bar"><i style="width:${100 * me.mp / max}%"></i></div></div>${st}`;
    renderTroops(me);
  } else $('#c-me').innerHTML = '<h3>Spettatore</h3><p class="muted">Tutti i condottieri sono già guidati da qualcuno.</p>';
  $('#c-armies').innerHTML = `<h3>Condottieri</h3>${s.armies.map(a => `<div class="c-army ${a.hero === app.hero ? 'me' : ''}" data-hero="${a.hero}">
    <div class="dot" style="border-color:${HEROES[a.hero].palette.accent}">${heroArtSVG(a.hero, 'dt' + a.hero)}</div>
    <div class="info"><b>${HEROES[a.hero].name}</b><span>${a.human ? a.player + (a.connected ? '' : ' (assente)') : 'computer'}${a.status === 'battle' ? ' · ⚔ in battaglia' : a.status === 'routed' ? ' · in riordino' : a.human && a.done ? ' · ha finito' : ''}</span></div>
    <div class="score"><b>${owned(a.hero)}</b> città · ${a.units.reduce((n, u) => n + u.men.length, 0)} uomini<br>💰 ${a.gold} · ${a.wins}V ${a.losses}S</div></div>`).join('')}`;
  $('#c-log').innerHTML = [...s.log].reverse().map(l => `<li class="${l.kind}">${l.text}</li>`).join('');
  const cannot = !me || me.done || me.status === 'battle';
  for (const b of [$('#c-endday'), $('#c-endday-map')]) {
    b.disabled = cannot;
    b.innerHTML = me?.done ? '⏳ In attesa degli altri…' : '☾ Fine giornata';
  }
  // quando la marcia di oggi è finita il pulsante sulla mappa lampeggia
  $('#c-endday-map').classList.toggle('ready', !!me && !cannot && me.mp <= 0);
}
// giorno di paga: conto alla rovescia e avviso se l'oro non basterà
function payHTML(me, s) {
  const n = s.payIn, when = n === 0 ? 'stasera, a fine giornata' : n === 1 ? 'domani sera' : `fra ${n} giorni`;
  const expected = me.gold + me.income * n, short = me.wage - expected;
  const perMan = Math.max(1, Math.round(me.wage / Math.max(1, me.units.reduce((k, u) => k + (u.type === 'comandante' ? 0 : u.men.length), 0))));
  return `<div class="c-pay ${short > 0 ? 'warn' : ''}" title="Ogni ${ECONOMY.payEvery} giorni i soldati pretendono il soldo: chi non viene pagato se ne va.">
    <span>⚖ Paga delle truppe <b>${when}</b>: ${me.wage} fiorini</span>
    ${short > 0 ? `<small>Mancano ${short} fiorini: circa ${Math.ceil(short / perMan)} soldati se ne andranno! Conquista città o fermati con meno truppe.</small>` : ''}</div>`;
}

// truppe dell'esercito: forza, feriti, reintegro e nuovi plotoni (solo in una propria città)
function renderTroops(me) {
  const city = map.cities.find(c => c.col === me.col && c.row === me.row && app.state.owners[c.id] === me.hero);
  const canBuy = city && me.status !== 'battle';
  const rows = me.units.map(u => {
    const info = typeInfo(u.type), full = fullMen(u.type), m = maxHp(u.type, me.hero);
    const hurt = u.men.filter(h => h < m).length, cost = refillCost(u), miss = full - u.men.length;
    const name = u.type === 'comandante' ? `${HEROES[me.hero].name.split(' ').at(-1)} e scorta` : typeName(u.type);
    return `<div class="c-unit"><span class="ic">${info.icon}</span><div class="nm"><b>${name}</b>
      <span>${u.men.length}/${full} uomini${hurt ? ` · <span class="c-hurt">${hurt} feriti</span>` : ''}</span>
      <div class="bar"><i style="width:${100 * u.men.length / full}%"></i><em style="width:${100 * hurt / full}%"></em></div></div>
      ${miss ? `<button data-refill="${u.id}" ${canBuy && cost <= me.gold ? '' : 'disabled'} title="Reintegra ${miss} uomini">+${miss} · ${cost}💰</button>` : ''}</div>`;
  }).join('');
  const shop = canBuy ? `<div class="c-shop"><small>Assolda un nuovo plotone a ${city.name} (${me.units.length}/${ECONOMY.maxPlatoons}):</small>
      <div class="c-shop-grid">${RECRUITABLE.map(t => `<button data-raise="${t}" ${newPlatoonCost(t) <= me.gold && me.units.length < ECONOMY.maxPlatoons ? '' : 'disabled'} title="${typeName(t)}: ${fullMen(t)} uomini">
        ${typeInfo(t).icon} ${typeInfo(t).name.replace('Fanteria pesante — ', '')}<b>${newPlatoonCost(t)}💰</b></button>`).join('')}</div></div>`
    : (() => {
      const mine = map.cities.filter(c => app.state.owners[c.id] === me.hero).sort((x, y) => distance(x, me) - distance(y, me));
      const near = mine[0];
      return `<div class="c-shop-note"><b>Per arruolare</b> porta l'esercito dentro una tua città o un tuo castello (quelli con la tua bandiera).
        ${near ? `<button data-goto="${near.id}">⚑ La più vicina: ${near.name}</button>` : 'Non hai più città: conquistane una (basta entrarci).'}
        <small>I feriti guariscono in 3 giorni (2 fermi in una tua città).</small></div>`;
    })();
  $('#c-troops').innerHTML = `<h3>Truppe e arruolamento · ${me.units.reduce((n, u) => n + u.men.length, 0)} uomini</h3>${rows}${shop}`;
}
$('#c-troops').addEventListener('click', e => {
  const go = e.target.closest('[data-goto]');
  if (go) { const c = map.cities.find(x => x.id === go.dataset.goto); centerOn(c.col, c.row, Math.max(cam.zoom, 1.1)); return; }
  const r = e.target.closest('[data-refill]'), n = e.target.closest('[data-raise]');
  if (!r && !n) return;
  socket.emit(r ? 'campaign:recruit' : 'campaign:raise', r ? { unitId: r.dataset.refill } : { type: n.dataset.raise }, res => {
    if (!res.ok) { toast(res.error); sound.play('error'); return; }
    sound.play('select'); toast(`Pagati ${res.cost} fiorini`);
  });
});
$('#c-armies').addEventListener('click', e => {
  const r = e.target.closest('[data-hero]'); if (!r) return;
  const a = app.state.armies.find(x => x.hero === r.dataset.hero);
  if (a) centerOn(a.col, a.row, Math.max(cam.zoom, 1));
});

// ------------------------------------------------------------------ battaglia: si passa alla mappa tattica
function checkBattle() {
  const me = myArmy();
  if (!me || me.status !== 'battle' || !me.battle || app.battleShown === me.battle) return;
  app.battleShown = me.battle;
  const b = app.state.battles[me.battle];
  const foe = b.attacker === me.hero ? b.defender : b.attacker;
  const box = $('#c-battle .cb-box');
  let n = 5;
  box.innerHTML = `<h2>⚔ Battaglia!</h2><div class="cb-place">${b.attacker === me.hero ? `Attacchi ${heroName(foe)}` : `${heroName(foe)} ti attacca`} ${b.place} · ${SCENARIOS[b.scenario]?.name ?? ''}</div>
    <div class="cb-vs">${portrait(b.attacker)}<span class="sw">⚔</span>${portrait(b.defender)}</div>
    <div class="cb-names"><span>${heroName(b.attacker)}</span><span>${heroName(b.defender)}</span></div>
    <button class="primary cb-go">Al campo di battaglia</button><div class="cb-count">Gli eserciti si schierano… <span>${n}</span></div>`;
  $('#c-battle').hidden = false;
  sound.play('horn');
  const go = () => { location.href = `/?partita=${me.battle}`; };
  box.querySelector('.cb-go').onclick = go;
  const t = setInterval(() => { n--; box.querySelector('.cb-count span').textContent = n; if (n <= 0) { clearInterval(t); go(); } }, 1000);
}

// ------------------------------------------------------------------ rete
socket.on('campaign', s => {
  const prev = app.state;
  app.state = s;
  for (const a of s.armies) {
    const old = prev?.armies.find(x => x.hero === a.hero);
    if (old && (old.col !== a.col || old.row !== a.row) && a.lastPath?.length > 1) app.anim.set(a.hero, { path: a.lastPath, start: performance.now(), dur: 250 * a.lastPath.length });
  }
  if (prev && s.day !== prev.day) dayBanner(prev, s);
  renderSide();
  checkBattle();
});

// annuncio del nuovo giorno: cosa è successo nella notte (marce del computer, paga)
function dayBanner(prev, s) {
  const seen = new Set(prev.log.map(l => l.t + l.text));
  const news = s.log.filter(l => !seen.has(l.t + l.text) && l.kind !== 'day').slice(-4);
  const el = $('#c-banner');
  el.innerHTML = `<div class="cbn-date">${s.date}</div><div class="cbn-day">Giorno ${s.day} · tocca a te</div>
    ${news.length ? `<ul>${news.map(l => `<li class="${l.kind}">${l.text}</li>`).join('')}</ul>` : ''}`;
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(dayBanner.h); dayBanner.h = setTimeout(() => (el.hidden = true), news.length ? 5000 : 2600);
  sound.play('yourTurn');
}
$('#c-banner')?.addEventListener('click', () => ($('#c-banner').hidden = true));

function enter() {
  const name = localStorage.getItem('bs-name') || '';
  const hero = localStorage.getItem('bs-hero') || HERO_IDS[0];
  const params = new URLSearchParams(location.search);
  const code = params.get('campagna') || localStorage.getItem('bs-campaign');
  const done = res => {
    if (!res.ok) {
      if (params.get('campagna')) toast(res.error);
      localStorage.removeItem('bs-campaign');
      return socket.emit('campaign:create', { name, token, hero }, done);
    }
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
  else socket.emit('campaign:create', { name, token, hero }, done);
}
socket.on('connect', enter);

// mappa: dalla cache del browser se c'è, altrimenti si disegna (calcolo in parallelo) e si salva
const MAP_KEY = `campagna-v${MAP_VERSION}-${CHEX}`;
(async () => {
  const t0 = performance.now();
  let img = await loadMap(MAP_KEY), from = 'cache';
  if (!img) {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30))); // lascia comparire la schermata d'attesa
    img = await renderCampaign(map); from = 'disegno';
    setTimeout(() => saveMap(MAP_KEY, img), 500);
  }
  app.terrain = img; app.mapLoad = { from, ms: Math.round(performance.now() - t0) };
  console.log(`[mappa] pronta da ${from} in ${app.mapLoad.ms} ms`);
  $('#c-loading').hidden = true;
  requestAnimationFrame(loop);
})();
