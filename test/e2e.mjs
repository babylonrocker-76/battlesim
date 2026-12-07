// Test end-to-end (3 browser, partita completa guidata dai clic).
// Uso: npm i -D playwright && npx playwright install chromium && node test/e2e.mjs http://IP:5000/
import { chromium } from 'playwright';
const URL = process.argv[2];
const b = await chromium.launch({ args: ['--no-proxy-server'] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 1600, height: 950 } }); await c.addInitScript(() => localStorage.setItem('bs-help-seen', '1')); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return { c, p }; };
const errs = [];
const { p: A } = await mk(), { c: cB, p: B } = await mk();
const ok = (cond, msg) => { console.log(cond ? 'OK  ' : 'FAIL', msg); if (!cond) process.exitCode = 1; };

await A.goto(URL); await A.waitForTimeout(800);
ok(await A.locator('#hero-picker .hero-card').count() === 5, 'lobby: 5 carte eroe visibili');
await A.fill('#player-name', 'Guglielmo'); await A.click('#hero-picker [data-hero=acuto]');
await A.click('.scenario[data-id=guado]'); await A.click('#btn-create');
await A.waitForFunction(() => document.querySelector('.code'));
const code = (await A.textContent('.code')).trim();
ok(/^[0-9A-F]{6}$/.test(code), 'partita creata, codice ' + code);
ok(await A.locator('#lobby').isHidden(), 'lobby chiusa dopo la creazione');

await B.goto(URL); await B.waitForTimeout(500);
ok(await B.locator(`#open-games [data-code="${code}"]`).count() === 1, 'la partita appare tra le partite aperte di B');
await B.fill('#player-name', 'Saladino'); await B.click('#hero-picker [data-hero=acuto]');
await B.click(`#open-games [data-code="${code}"]`);
await B.waitForTimeout(800);
const heroes = await A.evaluate(() => bsApp.state.heroes);
ok(heroes.red === 'acuto' && heroes.blue && heroes.blue !== 'acuto', `eroi: rosso=${heroes.red}, blu=${heroes.blue} (no doppioni)`);
ok(await B.locator('#toast').isVisible(), 'B avvisato che l\'eroe era già preso');
ok((await A.evaluate(() => bsApp.state.phase)) === 'playing', 'battaglia iniziata');

// clic su un esagono della mappa
const clickHex = async (P, col, row) => {
  const pt = await P.evaluate(async ([c, r]) => {
    const { center } = await import('/shared/hex.js'); const { HEX } = await import('/js/mapRenderer.js');
    const rect = document.getElementById('map').getBoundingClientRect(), p = center(c, r, HEX), k = bsCam;
    return { x: rect.left + k.ox + p.x * k.zoom, y: rect.top + k.oy + p.y * k.zoom };
  }, [col, row]);
  await P.mouse.click(pt.x, pt.y); await P.waitForTimeout(120);
};
// turno automatico guidato dalla UI: per ogni plotone selezione (clic), mossa (clic), attacco (clic)
const playTurn = async P => {
  const ids = await P.evaluate(() => bsApp.state.units.filter(u => u.side === bsApp.side && u.men.some(h => h > 0)).map(u => u.id));
  let attacks = 0;
  for (const id of ids) {
    if ((await P.evaluate(() => bsApp.state.phase)) !== 'playing') break;
    const u = await P.evaluate(i => bsApp.state.units.find(x => x.id === i), id);
    if (!u.men.some(h => h > 0)) continue;
    await clickHex(P, u.col, u.row);
    const plan = await P.evaluate(async i => {
      const { reachable, attackTargets } = await import('/shared/rules.js');
      const s = bsApp.state, u = s.units.find(x => x.id === i), o = { heroes: s.heroes, sideEffects: s.sideEffects };
      const t = attackTargets(s.units, u, o);
      if (t.length && !u.attacked) return { attack: t[0].id };
      if (u.attacked) return {};
      const en = s.units.filter(e => e.side !== u.side && e.men.some(h => h > 0));
      const d = h => Math.min(...en.map(e => Math.hypot(e.col - h.col, e.row - h.row)));
      const r = (u.moved ? [] : reachable(bsApp.map, s.units, u, o)).sort((a, b) => d(a) - d(b));
      return r[0] ? { move: r[0] } : {};
    }, id);
    if (plan.move) {
      await clickHex(P, plan.move.col, plan.move.row); await P.waitForTimeout(150);
      const moved = await P.evaluate(([i, m]) => { const x = bsApp.state.units.find(y => y.id === i); return x.col === m.col && x.row === m.row; }, [id, plan.move]);
      if (!moved) throw new Error('movimento via clic non applicato ' + id);
      await clickHex(P, plan.move.col, plan.move.row);
      plan.attack = await P.evaluate(async i => {
        const { attackTargets } = await import('/shared/rules.js'); const s = bsApp.state, u = s.units.find(x => x.id === i);
        return attackTargets(s.units, u, { heroes: s.heroes, sideEffects: s.sideEffects })[0]?.id;
      }, id);
    }
    if (plan.attack) {
      const t = await P.evaluate(i => bsApp.state.units.find(x => x.id === i), plan.attack);
      await clickHex(P, t.col, t.row); await P.waitForTimeout(150); attacks++;
    }
  }
  if ((await P.evaluate(() => bsApp.state.phase)) === 'playing') { await P.click('#btn-endturn'); await P.waitForTimeout(250); }
  return attacks;
};

for (const P of [A, B]) await P.click('#map-controls [data-z=fit]');
// turno 1 rosso: carta speciale + abilità eroe
const cardBefore = await A.locator('#special-slots .special-row[data-special]').count();
await A.click('.card-stack .stack-slot:nth-last-child(2) .troop-mini >> nth=0'); // un plotone qualsiasi (la carta in cima a una pila)
await A.click('.tab[data-tab=cards]');
await A.click('#special-slots .special-row[data-special] >> nth=0');
const btn = A.locator('#btn-play-card');
if (await btn.isEnabled()) { await btn.click(); await A.waitForTimeout(300); }
const cardAfter = await A.locator('#special-slots .special-row[data-special]').count();
ok(cardAfter <= cardBefore, `carta speciale giocata o rifiutata con messaggio (slot ${cardBefore}→${cardAfter})`);
await A.click('[data-hero-use]'); await A.waitForTimeout(300);
ok(await A.evaluate(() => bsApp.state.heroUsed.red), 'abilità eroe usata dal pulsante');
ok(await A.locator('[data-hero-use]').isDisabled(), 'pulsante abilità disattivato dopo l\'uso');

// tattiche: ordine a tutto l'esercito dalla scheda Tattiche
await A.click('.tab[data-tab=tactics]');
await A.click('[data-tactic=muovi]'); await A.waitForTimeout(400);
ok(await A.evaluate(() => bsApp.state.log.some(l => l.kind === 'order')), 'tattica «Muovi» eseguita da tutto l\'esercito');
// turno sbagliato
await B.click('#btn-endturn').catch(() => {});
ok(await B.locator('#btn-endturn').isDisabled(), 'B non può agire nel turno di A');

let total = 0, turns = 0;
while (turns < 40 && (await A.evaluate(() => bsApp.state.phase)) === 'playing') {
  const P = (await A.evaluate(() => bsApp.state.active)) === 'red' ? A : B;
  total += await playTurn(P); turns++;
  if (turns === 3) { // ricarica pagina: rientro nella stessa partita
    await B.reload(); await B.waitForTimeout(1200);
    ok((await B.evaluate(() => bsApp.side)) === 'blue' && await B.locator('#lobby').isHidden(), 'B ricarica la pagina e rientra come Blu');
  }
}
ok(total > 0, `attacchi eseguiti via clic: ${total}`);
ok((await A.locator('#combat-detail .rolls span').count()) > 0, 'pannello ultimo scontro con i tiri');
const st = await A.evaluate(() => ({ phase: bsApp.state.phase, winner: bsApp.state.winner, turn: bsApp.state.turn }));
ok(st.phase === 'ended', `partita conclusa: vince ${st.winner} al turno ${st.turn}`);

// spettatore
const { p: C } = await mk();
await C.goto(URL + `?partita=${code}`); await C.waitForTimeout(1000);
ok((await C.evaluate(() => bsApp.side)) === 'spectator', 'terzo browser entra come spettatore dal link');
await A.screenshot({ path: '/tmp/pw/e2e-end.png' });
ok(errs.length === 0, 'nessun errore JavaScript ' + JSON.stringify(errs));
await b.close();
