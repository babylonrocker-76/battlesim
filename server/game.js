// Stato e logica autoritativa di una partita.
import { generateMap, SCENARIOS } from '../shared/scenarios.js';
import { DEFAULT_ARMY, typeInfo, typeName, unitInfo } from '../shared/troops.js';
import { HEROES, HERO_IDS, auraFor, heroAttackMods, heroDefenseMods } from '../shared/heroes.js';
import { terrainInfo } from '../shared/terrain.js';
import { DEPLOYMENTS } from '../shared/deployments.js';
import { TACTICS, pickTarget, advanceHex, retreatHex } from '../shared/tactics.js';
import { SPECIAL_CARDS, HAND_SIZE } from '../shared/specialCards.js';
import { resolveAttack, aliveMen, rollDice } from '../shared/combat.js';
import { resolveLineBattle } from '../shared/battle.js';
import { reachable, attackTargets, unitAt } from '../shared/rules.js';
import { distance } from '../shared/hex.js';

const SIDES = ['red', 'blue'];
export const SIDE_NAME = { red: 'Rosso', blue: 'Blu' };

export class Game {
  constructor(code, scenario, seed = Math.floor(Math.random() * 1e9), deployment = 'linea') {
    if (!SCENARIOS[scenario]) throw new Error('Scenario sconosciuto');
    this.deployment = DEPLOYMENTS[deployment] ? deployment : 'linea';
    this.code = code;
    this.scenario = scenario;
    this.seed = seed;
    this.map = generateMap(scenario, seed);
    this.players = { red: null, blue: null };
    this.phase = 'waiting';
    this.turn = 1;
    this.active = 'red';
    this.winner = null;
    this.log = [];
    this.heroes = { red: null, blue: null };
    this.heroUsed = { red: false, blue: false };
    this.sideEffects = { red: {}, blue: {} };
    this.battleTurn = { red: 0, blue: 0 };
    this.lastBattle = null;
    this.createdAt = Date.now();
    this.setupArmies();
  }

  addLog(text, kind = 'info') {
    this.log.push({ t: Date.now(), turn: this.turn, text, kind });
    if (this.log.length > 300) this.log.shift();
  }

  setupArmies() {
    this.units = [];
    this.hands = {};
    let n = 0;
    const placement = DEPLOYMENTS[this.deployment].place(this.map, DEFAULT_ARMY);
    for (const side of SIDES) {
      for (const p of placement[side]) {
        const info = typeInfo(p.type);
        this.units.push({
          id: `${side[0]}${++n}`, side, type: p.type,
          col: p.col, row: p.row,
          men: Array(info.men).fill(info.hp),
          moved: false, attacked: false, effects: {},
        });
      }
      const ids = Object.keys(SPECIAL_CARDS);
      this.hands[side] = Array.from({ length: HAND_SIZE }, (_, i) => ({
        uid: `${side}-c${i}`, card: ids[Math.floor(Math.random() * ids.length)],
      }));
    }
  }

  opts() { return { heroes: this.heroes, sideEffects: this.sideEffects }; }

  assignHero(side, wanted) {
    const other = this.heroes[side === 'red' ? 'blue' : 'red'];
    const free = HERO_IDS.filter(h => h !== other);
    const hero = free.includes(wanted) ? wanted : free[Math.floor(Math.random() * free.length)];
    this.heroes[side] = hero;
    const cmd = this.units.find(u => u.side === side && u.type === 'comandante');
    cmd.heroId = hero;
    cmd.men = Array(typeInfo('comandante').men).fill(HEROES[hero].stats.hp);
  }

  join(name, token, heroId) {
    for (const s of SIDES) if (this.players[s]?.token === token) { this.players[s].connected = true; return s; }
    const free = SIDES.find(s => !this.players[s]);
    if (!free) return 'spectator';
    this.players[free] = { name: String(name || SIDE_NAME[free]).slice(0, 24), token, connected: true };
    this.assignHero(free, heroId);
    this.addLog(`${this.players[free].name} guida l'esercito ${SIDE_NAME[free]} agli ordini di ${HEROES[this.heroes[free]].name}.`);
    if (this.players.red && this.players.blue && this.phase === 'waiting') {
      this.phase = 'playing';
      this.addLog(`La battaglia ha inizio! Turno 1: muove ${SIDE_NAME.red}.`, 'turn');
    }
    return free;
  }

  disconnect(token) {
    for (const s of SIDES) if (this.players[s]?.token === token) this.players[s].connected = false;
  }

  unit(id) { return this.units.find(u => u.id === id); }

  check(side, unitId) {
    if (this.phase !== 'playing') throw new Error('La partita non è in corso');
    if (side !== this.active) throw new Error('Non è il tuo turno');
    if (unitId === undefined) return null;
    const u = this.unit(unitId);
    if (!u || u.side !== side || aliveMen(u) === 0) throw new Error('Unità non valida');
    return u;
  }

  action(side, a) {
    switch (a.type) {
      case 'move': return this.move(side, a.unitId, a.col, a.row);
      case 'attack': return this.attack(side, a.unitId, a.targetId);
      case 'card': return this.playCard(side, a.cardUid, a.unitId);
      case 'endTurn': return this.endTurn(side);
      case 'hero': return this.useHero(side);
      case 'order': return this.order(side, a.tactic, a.unitId);
      case 'battle': return this.battle(side);
      default: throw new Error('Azione sconosciuta');
    }
  }

  move(side, unitId, col, row) {
    const u = this.check(side, unitId);
    if (u.moved) throw new Error('Questa unità ha già mosso');
    const dest = reachable(this.map, this.units, u, this.opts()).find(h => h.col === col && h.row === row);
    if (!dest) throw new Error('Destinazione non raggiungibile');
    u.col = col; u.row = row; u.moved = true;
    return null;
  }

  attack(side, unitId, targetId) {
    const u = this.check(side, unitId);
    if (u.attacked) throw new Error('Questa unità ha già attaccato');
    const t = attackTargets(this.units, u, this.opts()).find(x => x.id === targetId);
    if (!t) throw new Error('Bersaglio fuori portata');
    const def = this.unit(targetId);
    const terr = x => this.map.terrain[x.row * this.map.cols + x.col];
    const base = { heroes: this.heroes, units: this.units };
    const result = resolveAttack(u, def, {
      ranged: t.ranged,
      attackerTerrain: terr(u), defenderTerrain: terr(def),
      aura: auraFor(u, this.units, this.heroes), defenderAura: auraFor(def, this.units, this.heroes),
      hooks: {
        attackMods: (unit, c) => heroAttackMods(unit, { ...base, ...c }, this.sideEffects[unit.side]),
        defenseMods: (unit, c) => heroDefenseMods(unit, { ...base, ...c }, this.sideEffects[unit.side]),
      },
    });
    u.attacked = true; u.moved = true;
    delete u.effects.attackBonus; delete u.effects.rangeBonus;
    for (const v of result.volleys) {
      const A = this.unit(v.attacker), D = this.unit(v.defender);
      const verb = v === result.volleys[0] ? (t.ranged ? 'tira su' : 'attacca') : 'risponde a';
      this.addLog(`${typeName(A.type)} (${SIDE_NAME[A.side]}) ${verb} ${typeName(D.type)}: ${v.hits}/${v.rolls.length} colpi, ${v.killed} caduti` +
        (aliveMen(D) === 0 ? ` — plotone distrutto!` : ''), 'combat');
    }
    this.checkVictory();
    return { attackerId: u.id, defenderId: def.id, ...result };
  }

  combatCtx(att, def) {
    const terr = x => this.map.terrain[x.row * this.map.cols + x.col];
    const base = { heroes: this.heroes, units: this.units };
    return {
      attackerTerrain: terr(att), defenderTerrain: terr(def),
      aura: auraFor(att, this.units, this.heroes),
      hooks: {
        attackMods: (unit, c) => heroAttackMods(unit, { ...base, ...c }, this.sideEffects[unit.side]),
        defenseMods: (unit, c) => heroDefenseMods(unit, { ...base, ...c }, this.sideEffects[unit.side]),
      },
    };
  }

  // Battaglia campale: gli eserciti schierati in linea si scontrano (3 scontri)
  battle(side, rand = Math.random) {
    this.check(side);
    if (this.deployment !== 'linea') throw new Error('La battaglia campale richiede lo schieramento in linea');
    if (this.battleTurn[side] === this.turn) throw new Error('Hai già dato battaglia in questo turno');
    this.battleTurn[side] = this.turn;
    const r = resolveLineBattle(this.units, { attackerSide: side, heroes: this.heroes, ctxFor: (a, d) => this.combatCtx(a, d), rand });
    for (const u of this.units) if (u.side === side) { u.moved = true; u.attacked = true; delete u.effects.attackBonus; delete u.effects.rangeBonus; }
    const I = r.initiative;
    this.addLog(`${SIDE_NAME[side]} dà battaglia su tutta la linea!`, 'combat');
    this.addLog(`Iniziativa: Rosso ${I.red.roll}${I.red.bonus ? `+${I.red.bonus}` : ''}=${I.red.total}, Blu ${I.blue.roll}${I.blue.bonus ? `+${I.blue.bonus}` : ''}=${I.blue.total}` +
      `${I.rerolls ? ` (${I.rerolls} spareggi)` : ''} — colpisce per primo ${SIDE_NAME[I.first]}.`, 'combat');
    for (const c of r.clashes) {
      const L = c.losses;
      this.addLog(`Scontro ${c.n}: Rosso ${L.red.dead} morti, ${L.red.wounded} feriti · Blu ${L.blue.dead} morti, ${L.blue.wounded} feriti.`, 'combat');
    }
    const lost = s => r.end[s].dead - r.start[s].dead;
    this.addLog(`Esito: Rosso perde ${lost('red')} uomini, Blu ${lost('blue')}` + (r.winner ? ` — giornata favorevole a ${SIDE_NAME[r.winner]}.` : ' — esito incerto.'), 'combat');
    this.lastBattle = { ...r, turn: this.turn, clashes: r.clashes.map(({ phases, ...c }) => ({ ...c, phases: phases.map(({ rolls, ...p }) => p) })) };
    this.checkVictory();
    return r;
  }

  playCard(side, cardUid, unitId) {
    const u = this.check(side, unitId);
    const hand = this.hands[side];
    const i = hand.findIndex(c => c.uid === cardUid);
    if (i < 0) throw new Error('Carta non disponibile');
    const card = SPECIAL_CARDS[hand[i].card];
    const info = unitInfo(u);
    if (card.cavalryOnly && !info.mounted) throw new Error('Carta utilizzabile solo dalla cavalleria');
    if (card.archerOnly && u.type !== 'arciere') throw new Error('Carta utilizzabile solo dagli arcieri');
    let extra = '';
    switch (card.id) {
      case 'carica': u.effects.attackBonus = (u.effects.attackBonus ?? 0) + 3; break;
      case 'muro_scudi': u.effects.acBonus = 2; break;
      case 'pioggia_frecce': u.effects.rangeBonus = 2; u.effects.attackBonus = (u.effects.attackBonus ?? 0) + 1; break;
      case 'grido': u.moved = false; u.attacked = false; break;
      case 'marcia_forzata': u.effects.moveBonus = 2; break;
      case 'cerusico': {
        let pts = rollDice('1d6');
        extra = ` (+${pts} PV)`;
        // cura gli uomini feriti, poi rialza un caduto
        for (let j = 0; j < u.men.length && pts > 0; j++) {
          if (u.men[j] > 0 && u.men[j] < info.hp) { const d = Math.min(pts, info.hp - u.men[j]); u.men[j] += d; pts -= d; }
        }
        const dead = u.men.findIndex(h => h === 0);
        if (pts > 0 && dead >= 0) u.men[dead] = Math.min(info.hp, pts);
        break;
      }
    }
    hand.splice(i, 1);
    this.addLog(`${SIDE_NAME[side]} gioca «${card.name}» su ${typeName(u.type)}${extra}.`, 'card');
    return null;
  }

  // Tattiche di battaglia: ordine a un plotone (unitId) o a tutto l'esercito (unitId omesso)
  order(side, tactic, unitId) {
    this.check(side);
    if (!TACTICS[tactic]) throw new Error('Tattica sconosciuta');
    if (tactic === 'battaglia') return this.battle(side);
    const list = unitId ? [this.check(side, unitId)] : this.units.filter(u => u.side === side && aliveMen(u) > 0);
    const results = [];
    let acted = 0;
    for (const u of list) {
      if (this.phase !== 'playing' || aliveMen(u) === 0) continue;
      const o = this.opts();
      if (tactic === 'ritirati') {
        if (u.moved) continue;
        const h = retreatHex(this.map, this.units, u, o);
        if (h) { u.col = h.col; u.row = h.row; }
        u.moved = true; u.attacked = true; acted++;
        continue;
      }
      if (!u.moved && !(tactic === 'attacca' && !u.attacked && pickTarget(this.units, u, o))) {
        const h = advanceHex(this.map, this.units, u, o);
        if (h) { u.col = h.col; u.row = h.row; u.moved = true; acted++; }
      }
      if (tactic === 'attacca' && !u.attacked) {
        const t = pickTarget(this.units, u, o);
        if (t) { results.push(this.attack(side, u.id, t.id)); acted++; }
      }
    }
    const who = unitId ? typeName(list[0].type) : 'tutto l\'esercito';
    this.addLog(`${SIDE_NAME[side]} ordina «${TACTICS[tactic].name}» a ${who}${acted ? '' : ' (nessuna azione possibile)'}.`, 'order');
    return results.at(-1) ?? null;
  }

  useHero(side) {
    this.check(side);
    if (this.heroUsed[side]) throw new Error('Abilità dell\'eroe già usata in questa battaglia');
    const hero = HEROES[this.heroes[side]];
    const cmd = this.units.find(u => u.side === side && u.type === 'comandante');
    const fx = this.sideEffects[side];
    let extra = '';
    switch (hero.id) {
      case 'bande_nere': fx.cavalryCharge = true; break;
      case 'acuto': fx.ambush = true; fx.ambushDefense = true; break;
      case 'sforza': {
        fx.reserves = true;
        const ids = Object.keys(SPECIAL_CARDS);
        const hand = this.hands[side];
        let n = 0;
        while (hand.length < HAND_SIZE) hand.push({ uid: `${side}-r${Date.now()}-${n++}`, card: ids[Math.floor(Math.random() * ids.length)] });
        extra = ` (${n} nuove carte)`;
        break;
      }
      case 'gattamelata':
        for (const u of this.units) if (u.side === side && aliveMen(u) > 0 && !u.attacked) {
          u.moved = false; u.effects.moveBonus = (u.effects.moveBonus ?? 0) + 2;
        }
        break;
      case 'colleoni': {
        const hits = [];
        for (const e of this.units) {
          if (e.side === side || aliveMen(e) === 0 || distance(e, cmd) > 3) continue;
          const ac = unitInfo(e).armorClass + terrainInfo(this.map.terrain[e.row * this.map.cols + e.col]).defense;
          let killed = 0;
          for (let i = 0; i < 4; i++) {
            const d20 = 1 + Math.floor(Math.random() * 20);
            if (d20 === 20 || (d20 !== 1 && d20 + 3 >= ac)) {
              const j = e.men.findIndex(h => h > 0);
              if (j >= 0) { e.men[j] = Math.max(0, e.men[j] - rollDice('1d8')); if (!e.men[j]) killed++; }
            }
          }
          hits.push(`${typeName(e.type)} −${killed}`);
        }
        extra = hits.length ? `: ${hits.join(', ')}` : ': nessun nemico in portata';
        break;
      }
    }
    this.heroUsed[side] = true;
    this.addLog(`${hero.name} usa «${hero.active.name}»${extra}!`, 'hero');
    this.checkVictory();
    return null;
  }

  endTurn(side) {
    this.check(side);
    delete this.sideEffects[side].cavalryCharge; delete this.sideEffects[side].ambush; delete this.sideEffects[side].reserves;
    for (const u of this.units) if (u.side === side) { u.moved = false; u.attacked = false; delete u.effects.moveBonus; }
    this.active = side === 'red' ? 'blue' : 'red';
    if (this.active === 'red') this.turn++;
    for (const u of this.units) if (u.side === this.active) delete u.effects.acBonus;
    delete this.sideEffects[this.active].ambushDefense;
    this.addLog(`Turno ${this.turn}: muove ${SIDE_NAME[this.active]}.`, 'turn');
    return null;
  }

  checkVictory() {
    for (const side of SIDES) {
      const own = this.units.filter(u => u.side === side);
      const cmd = own.find(u => u.type === 'comandante');
      if ((cmd && aliveMen(cmd) === 0) || own.every(u => aliveMen(u) === 0)) {
        this.winner = side === 'red' ? 'blue' : 'red';
        this.phase = 'ended';
        this.addLog(`Vittoria dell'esercito ${SIDE_NAME[this.winner]}!`, 'victory');
        return;
      }
    }
  }

  publicState() {
    return {
      code: this.code, scenario: this.scenario, seed: this.seed, deployment: this.deployment,
      phase: this.phase, turn: this.turn, active: this.active, winner: this.winner,
      players: Object.fromEntries(SIDES.map(s => [s, this.players[s] && { name: this.players[s].name, connected: this.players[s].connected }])),
      units: this.units, hands: this.hands,
      heroes: this.heroes, heroUsed: this.heroUsed, sideEffects: this.sideEffects,
      battleTurn: this.battleTurn, lastBattle: this.lastBattle, log: this.log.slice(-80),
    };
  }
}
