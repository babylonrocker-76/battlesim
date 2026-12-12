// Assalti simulati alle mura (node tools/simulate-siege.mjs [N]): quanto è difficile prendere un castello o una città.
import { Game } from '../server/game.js';
import { typeInfo } from '../shared/troops.js';
import { aliveMen } from '../shared/combat.js';

const N = +(process.argv[2] || 300), ASSAULTS = +(process.argv[3] || 3), ONLY = process.argv[4];
const men = (g, s) => g.units.filter(u => u.side === s && aliveMen(u) > 0).reduce((a, u) => a + aliveMen(u), 0);
const army = list => ['comandante', ...list].map((type, i) => ({ id: `x${i}`, type, men: Array(typeInfo(type).men).fill(typeInfo(type).hp) }));
const rep = (t, n) => Array(n).fill(t);
// un esercito tipico del giocatore a metà campagna (~150 uomini) e uno grande (~240)
const MID = [...rep('picchiere', 4), ...rep('spadaccino', 3), ...rep('arciere', 3), ...rep('fanteria_leggera', 3), ...rep('cavalleria_leggera', 2)];
const BIG = [...rep('picchiere', 6), ...rep('spadaccino', 5), ...rep('arciere', 5), ...rep('fanteria_leggera', 4), ...rep('cavalleria_pesante', 3), ...rep('cavalleria_leggera', 2)];
const SMALL = [...rep('picchiere', 2), ...rep('spadaccino', 2), ...rep('arciere', 2), ...rep('fanteria_leggera', 2)];
// guarnigioni della campagna (shared GARRISON + rinforzi della minaccia)
const GARR = {
  'castello g.1': ['picchiere', 'arciere', 'fanteria_leggera', 'arciere'],
  'castello g.40': ['picchiere', 'arciere', 'fanteria_leggera', 'arciere', 'picchiere', 'spadaccino'],
  'castello g.80': ['picchiere', 'arciere', 'fanteria_leggera', 'arciere', 'picchiere', 'spadaccino', 'spadaccino', 'arciere'],
  'città media g.1': ['milizia', 'milizia', 'arciere', 'picchiere'],
  'fortezza g.1': ['picchiere', 'picchiere', 'arciere', 'arciere', 'spadaccino'],
};
const ARMIES = { 'piccolo': SMALL, 'medio': MID, 'grande': BIG };

function assault(att, def, engines, scenario, maxAssaults = 6, garrisonFactory) {
  const g = new Game('S', scenario, Math.floor(Math.random() * 1e9));
  g.setupCampaignArmies({ red: { units: army(att) }, blue: { units: garrisonFactory ? garrisonFactory(def) : army(def) } });
  g.join('A', 'a', 'sforza'); g.join('B', 'b', 'colleoni');
  g.campaign = { code: 'C', place: 'qui', citySize: 2, engines: { red: engines }, gold: { red: 1000 } };
  const m0 = men(g, 'red');
  g.action('red', { type: 'challenge' });
  g.action('blue', { type: 'refuge', choice: 'walls' });
  g.action('red', { type: 'siege', choice: 'assault' });
  let n = 0;
  for (;;) {
    n++;
    for (const s of ['red', 'blue']) if (g.stage === 'prepare' && !g.pending.prepare[s]) g.action(s, { type: 'prepare', use: 'none' });
    if (g.phase !== 'playing' || n >= maxAssaults) break;
    g.action('blue', { type: 'endTurn' });
    if (g.phase !== 'playing') break;
    g.action('red', { type: 'challenge' });
  }
  return { won: g.phase === 'ended' && g.winner === 'red', n, lost: m0 - men(g, 'red') };
}

const cases = [['nessuna', []], ['ariete', ['ariete']], ['ariete+torre+catapulta', ['ariete', 'torre', 'catapulta']], ['tutte (anche trabucco)', ['ariete', 'torre', 'catapulta', 'trabucco']]];
for (const [gname, garr] of Object.entries(GARR).filter(([k]) => !ONLY || k.includes(ONLY))) {
  const scen = gname.startsWith('città') ? 'citta_murata' : 'castello';
  for (const [aname, att] of Object.entries(ARMIES)) for (const [ename, eng] of cases) {
    let w1 = 0, w3 = 0, lost = 0;
    for (let i = 0; i < N; i++) {
      const r1 = assault(att, garr, eng, scen, 1); if (r1.won) w1++;
      const r3 = assault(att, garr, eng, scen, ASSAULTS); if (r3.won) { w3++; } lost += r3.lost;
    }
    console.log(`${gname.padEnd(16)} ${aname.padEnd(7)} macchine: ${ename.padEnd(24)} 1 assalto ${String(Math.round(100 * w1 / N)).padStart(3)}%  entro ${ASSAULTS} ${String(Math.round(100 * w3 / N)).padStart(3)}%  perdite medie ${Math.round(lost / N)}`);
  }
}
