// Simulazione: ogni schieramento contro ogni altro, stessi eserciti, chi attacca per primo alternato.
// Uso: node tools/simulate-formations.mjs [partite] [esercito: misto|base|cavalleria]
import { Game } from '../server/game.js';
import { FORMATION_IDS } from '../shared/formations.js';
const N = Number(process.argv[2] ?? 300);
const ARMIES = {
  misto: ['fanteria_leggera', 'fanteria_leggera', 'picchiere', 'spadaccino', 'arciere', 'arciere', 'cavalleria_leggera', 'cavalleria_pesante'],
  base: ['fanteria_leggera', 'fanteria_leggera', 'fanteria_leggera', 'fanteria_leggera', 'arciere', 'arciere'],
  cavalleria: ['cavalleria_leggera', 'cavalleria_leggera', 'cavalleria_pesante', 'cavalleria_pesante', 'fanteria_leggera', 'arciere'],
};
const army = ARMIES[process.argv[3] ?? 'misto'];
function play(fa, fb, redFirst) {
  const g = new Game('S', 'radura');
  g.setupTraining({ name: 'A', token: 'a', hero: 'colleoni', army }, { hero: 'gattamelata', difficulty: 'soldato', army });
  g.bot = null; g.botFormed = true;
  const F = { red: redFirst ? fa : fb, blue: redFirst ? fb : fa };
  g.formation('red', F.red); g.active = 'blue'; g.formation('blue', F.blue); g.active = 'red';
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 60) {
    const s = g.active;
    try { g.battle(s); } catch {}
    if (g.phase === 'playing') g.endTurn(s);
  }
  const a = redFirst ? 'red' : 'blue';
  return g.winner === a ? 1 : g.winner ? 0 : 0.5;
}
const ids = FORMATION_IDS;
console.log(`Esercito ${process.argv[3] ?? 'misto'}: % vittorie dello schieramento di riga contro quello di colonna (${N} partite, primo attacco alternato)\n`);
console.log('            ' + ids.map(i => i.padStart(10)).join(''));
const tot = {};
for (const a of ids) {
  let line = a.padEnd(12);
  for (const b of ids) {
    let w = 0;
    for (let i = 0; i < N; i++) w += play(a, b, i % 2 === 0);
    line += `${Math.round((100 * w) / N)}%`.padStart(10);
    tot[a] = (tot[a] ?? 0) + w / N;
  }
  console.log(line);
}
console.log('\nMedia:', ids.map(i => `${i} ${Math.round((100 * tot[i]) / ids.length)}%`).join(' · '));
