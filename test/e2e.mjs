// Test end-to-end (3 browser, partita completa guidata dai clic).
// Uso: npm i -D playwright && npx playwright install chromium && node test/e2e.mjs http://IP:5000/
import { chromium } from 'playwright';
const URL = process.argv[2];
const b = await chromium.launch({ args: ['--no-proxy-server'] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 1600, height: 950 } }); await c.addInitScript(() => localStorage.setItem('bs-help-seen', '1')); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return { c, p }; };
const errs = [];
const { p: A } = await mk(), { c: cB, p: B } = await mk();
const ok = (cond, msg) => { console.log(cond ? 'OK  ' : 'FAIL', msg); if (!cond) process.exitCode = 1; };

// tutorial: dalla pagina iniziale si arriva al primo rapporto seguendo solo le indicazioni della guida
{
  const c = await b.newContext({ viewport: { width: 1440, height: 860 } }), T = await c.newPage();
  T.on('pageerror', e => { ok(false, 'tutorial: errore ' + e.message); });
  const step = t => T.waitForFunction(x => { const e = document.querySelector('.tour-box'); return e && !e.hidden && e.querySelector('h3').textContent === x; }, t, { timeout: 8000 });
  const clickRing = async () => { await T.waitForTimeout(250); const r = await T.locator('.tour-ring').boundingBox(); await T.mouse.click(r.x + r.width / 2, r.y + r.height / 2); };
  await T.goto(URL); await T.click('#btn-tutorial');
  await step('Il tuo esercito'); await T.click('[data-tour=next]');
  for (const t of ['Una pedina, un plotone', 'Attacca!', 'Come schierarsi', 'Un aiuto per lo scontro', 'Si combatte']) { await step(t); await clickRing(); }
  await T.waitForSelector('#battle-report:not([hidden])');
  ok(await T.evaluate(() => !!bsApp.state.lastBattle), 'tutorial: la guida porta fino al primo scontro');
  await c.close();
}
await A.goto(URL); await A.waitForTimeout(800);
ok(await A.locator('#hero-picker .hero-card:visible').count() === 0, 'lobby: nessun eroe nella pagina principale');
await A.click('.theatre-card[data-theatre=crociata]');
ok(await A.locator('#hero-picker .hero-card:visible').count() === 9, 'pannello della crociata: 9 principi crociati');
await A.click('#campaign-panel .cp-close');
await A.click('.theatre-card[data-theatre=italia]');
ok(await A.locator('#hero-picker .hero-card:visible').count() === 9 && await A.locator('#hero-picker [data-hero=acuto]').count() === 1, 'pannello d\'Italia: 9 condottieri');
await A.click('#campaign-panel .cp-close');
await A.fill('#player-name', 'Guglielmo');
await A.click('#btn-battle-hero'); await A.click('#hero-picker [data-hero=acuto]'); await A.click('#campaign-panel .cp-close');
await A.selectOption('#scenario-select', 'guado'); await A.click('#btn-create');
await A.waitForFunction(() => document.querySelector('.code'));
const code = (await A.textContent('.code')).trim();
ok(/^[0-9A-F]{6}$/.test(code), 'partita creata, codice ' + code);
ok(await A.locator('#lobby').isHidden(), 'lobby chiusa dopo la creazione');

await B.goto(URL); await B.waitForTimeout(500);
ok(await B.locator(`#open-games [data-code="${code}"]`).count() === 1, 'la partita appare tra le partite aperte di B');
await B.fill('#player-name', 'Saladino');
await B.click('#btn-battle-hero'); await B.click('#hero-picker [data-hero=acuto]'); await B.click('#campaign-panel .cp-close');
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
const closeReport = async P => { if (await P.locator('#battle-report').isVisible()) await P.click('.br-close').catch(() => {}); };
// un turno: un plotone si muove via clic, poi «Dai battaglia» e le fasi 3 e 4 per entrambi
const FORMS = ['classico', 'cuneo', 'quadrato', 'doppia', 'mezzaluna', 'linea'];
const playTurn = async (P, Q, n, prep = {}) => {
  await closeReport(P); await closeReport(Q);
  const id = await P.evaluate(() => bsApp.state.units.find(u => u.side === bsApp.side && u.men.some(h => h > 0) && !u.moved && u.type !== 'comandante')?.id);
  if (id) {
    const u = await P.evaluate(i => bsApp.state.units.find(x => x.id === i), id);
    await clickHex(P, u.col, u.row);
    const dest = await P.evaluate(async i => {
      const { reachable } = await import('/shared/rules.js');
      const s = bsApp.state, u = s.units.find(x => x.id === i);
      return reachable(bsApp.map, s.units, u, { heroes: s.heroes, sideEffects: s.sideEffects })[0] ?? null;
    }, id);
    if (dest) {
      await clickHex(P, dest.col, dest.row); await P.waitForTimeout(150);
      const moved = await P.evaluate(([i, m]) => { const x = bsApp.state.units.find(y => y.id === i); return x.col === m.col && x.row === m.row; }, [id, dest]);
      if (!moved) throw new Error('movimento via clic non applicato ' + id);
    }
    await P.click('#btn-deselect');
  }
  await P.click('#btn-attack'); await P.waitForTimeout(300);
  await P.click(`[data-deploy="${FORMS[n % FORMS.length]}"]`); await Q.waitForSelector('[data-deploy]'); await Q.click('[data-deploy="keep"]');
  await P.waitForSelector('[data-prep]'); await Q.waitForSelector('[data-prep]');
  for (const [X, c] of [[P, prep.P], [Q, prep.Q]]) {
    if (c === 'card' && await X.locator('[data-prep="card"]').count()) { await X.click('[data-prep="card"] >> nth=0'); if (await X.locator('[data-prep-unit]').count()) await X.click('[data-prep-unit] >> nth=0'); }
    else if (c === 'hero') await X.click('[data-prep="hero"]');
    else await X.click('[data-prep="none"]');
    if (await X.locator('[data-prep-go]').isDisabled()) await X.click('[data-prep="none"]');
    await X.click('[data-prep-go]'); await X.waitForTimeout(200);
  }
  await P.waitForTimeout(900);
  return 1;
};

for (const P of [A, B]) await P.click('#map-controls [data-z=fit]');
// tattiche: ordine a tutto l'esercito dalla scheda Tattiche
await A.click('.tab[data-tab=tactics]');
await A.click('[data-tactic=muovi]'); await A.waitForTimeout(400);
ok(await A.evaluate(() => bsApp.state.log.some(l => l.kind === 'order')), 'tattica «Muovi» eseguita da tutto l\'esercito');
// turno sbagliato
await B.click('#btn-endturn').catch(() => {});
ok(await B.locator('#btn-endturn').isDisabled(), 'B non può agire nel turno di A');
ok(await B.locator('#btn-attack').isDisabled(), 'B non può dare battaglia nel turno di A');
await A.click('#btn-endturn'); await A.waitForTimeout(300);
// prima battaglia: Blu dà battaglia; Rosso gioca una carta, Blu il potere dell'eroe
const hand0 = await A.evaluate(() => bsApp.state.hands.red.length);
ok(hand0 === 0 && await A.evaluate(() => bsApp.state.hands.blue.length === 0), 'si parte senza carte bonus');
await playTurn(B, A, 0, { P: 'hero', Q: 'card' });
ok(await A.evaluate(() => bsApp.state.lastBattle?.reveal?.blue?.use === 'hero'), 'potere dell\'eroe usato nella fase 4');
ok(await A.evaluate(h => bsApp.state.hands.red.length < h || bsApp.state.lastBattle.reveal.red.use === 'none', hand0), 'carta giocata nella fase 4');
ok(await A.locator('#battle-report').isVisible(), 'il rapporto di battaglia si apre per tutti');
ok(await B.evaluate(() => bsApp.state.stage === 'facing'), 'dopo lo scontro gli eserciti tornano a fronteggiarsi');

let total = 0, turns = 0;
while (turns < 40 && (await A.evaluate(() => bsApp.state.phase)) === 'playing') {
  const red = (await A.evaluate(() => bsApp.state.active)) === 'red';
  total += await playTurn(red ? A : B, red ? B : A, turns + 1); turns++;
  if (turns === 3) { // ricarica pagina: rientro nella stessa partita
    await B.reload(); await B.waitForTimeout(1200);
    ok((await B.evaluate(() => bsApp.side)) === 'blue' && await B.locator('#lobby').isHidden(), 'B ricarica la pagina e rientra come Blu');
  }
}
ok(total > 0, `battaglie combattute con le 5 fasi: ${total + 1}`);
const st = await A.evaluate(() => ({ phase: bsApp.state.phase, winner: bsApp.state.winner, turn: bsApp.state.turn }));
ok(st.phase === 'ended', `partita conclusa: vince ${st.winner} al turno ${st.turn}`);

// spettatore
const { p: C } = await mk();
await C.goto(URL + `?partita=${code}`); await C.waitForTimeout(1000);
ok((await C.evaluate(() => bsApp.side)) === 'spectator', 'terzo browser entra come spettatore dal link');
await A.screenshot({ path: '/tmp/pw/e2e-end.png' });
ok(errs.length === 0, 'nessun errore JavaScript ' + JSON.stringify(errs));
await b.close();
