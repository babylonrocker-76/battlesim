// Stato e logica autoritativa di una partita.
import { generateMap, SCENARIOS } from '../shared/scenarios.js';
import { DEFAULT_ARMY, typeInfo, typeName, unitInfo } from '../shared/troops.js';
import { HEROES, HERO_IDS, auraFor, heroAttackMods, heroDefenseMods } from '../shared/heroes.js';
import { terrainInfo } from '../shared/terrain.js';
import { DEPLOYMENTS } from '../shared/deployments.js';
import { TACTICS, pickTarget, advanceHex, retreatHex } from '../shared/tactics.js';
import { SPECIAL_CARDS, HAND_SIZE } from '../shared/specialCards.js';
import { resolveAttack, aliveMen, rollDice, commanderProtected } from '../shared/combat.js';
import { resolveLineBattle } from '../shared/battle.js';
import { reachable, attackTargets, unitAt } from '../shared/rules.js';
import { distance } from '../shared/hex.js';
import { DIFFICULTIES, DEFAULT_DIFFICULTY, sanitizeArmy } from '../shared/training.js';
import { FORMATIONS, placeFormation, botFormation } from '../shared/formations.js';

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
    this.lastBattle = null;
    this.battles = { red: 0, blue: 0 };
    this.endReason = null;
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
    const hero = free.includes(wanted) || (HEROES[wanted]?.npc && wanted !== other) ? wanted : free[Math.floor(Math.random() * free.length)];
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

  // Avversario computer: occupa il posto libero; gioca con playBot()
  addBot(heroId) {
    if (this.phase !== 'waiting') throw new Error('La partita è già iniziata');
    const free = SIDES.find(s => !this.players[s]);
    this.bot = free;
    const taken = Object.values(this.heroes).filter(Boolean);
    const hero = heroId && !taken.includes(heroId) ? heroId : HERO_IDS.find(h => !taken.includes(h));
    this.join('Computer', `bot-${this.code}`, hero);
    return free;
  }

  // turno del computer: attacca con tutto l'esercito, poi passa
  playBot() {
    const side = this.bot;
    if (!side || this.phase !== 'playing' || this.active !== side) return null;
    let result = null;
    let ids;
    // il computer si schiera una volta, a inizio battaglia (la recluta resta in linea)
    if (!this.botFormed && !(this.training && DIFFICULTIES[this.training.difficulty]?.piecemeal)) {
      this.botFormed = true;
      const f = botFormation(this.units.filter(u => u.side === side), this.units.filter(u => u.side !== side));
      if (f !== 'linea') try { this.formation(side, f); } catch { /* nessun plotone libero */ }
    }
    // in allenamento, la recluta manda avanti solo una parte dell'esercito alla volta
    if (this.training && DIFFICULTIES[this.training.difficulty]?.piecemeal) {
      const ready = this.units.filter(u => u.side === side && aliveMen(u) > 0 && !u.attacked && u.type !== 'comandante');
      const k = Math.max(1, Math.ceil(ready.length / 2));
      ids = ready.sort(() => Math.random() - 0.5).slice(0, k).map(u => u.id);
    }
    try { result = this.battle(side, ids); } catch { /* nessun plotone disponibile */ }
    if (this.phase === 'playing') this.endTurn(side);
    return result;
  }

  setupCampaignArmies(sides) {
    const types = Object.fromEntries(SIDES.map(s => [s, sides[s].units.map(u => u.type)]));
    const placement = DEPLOYMENTS[this.deployment].place(this.map, types);
    this.units = [];
    let n = 0;
    for (const side of SIDES) {
      const pool = [...sides[side].units];
      for (const p of placement[side]) {
        const k = pool.findIndex(u => u.type === p.type), src = pool.splice(k, 1)[0];
        this.units.push({
          id: `${side[0]}${++n}`, side, type: p.type, cid: src.id, col: p.col, row: p.row,
          men: [...src.men], moved: false, attacked: false, effects: {},
        });
      }
    }
  }

  // Battaglia nata dalla campagna: i due lati sono già assegnati (giocatori o computer)
  // e gli eserciti già schierati; si gioca subito. sides = { red: {name, token, hero, bot}, blue: {...} }
  // Se sides[s].units è dato ([{id, type, men}]) l'esercito è quello della campagna: perdite e feriti inclusi.
  setupCampaign(sides, campaign) {
    if (sides.red.units && sides.blue.units) this.setupCampaignArmies(sides);
    for (const s of SIDES) {
      const p = sides[s];
      if (p.bot) this.bot = s;
      this.players[s] = { name: String(p.name || SIDE_NAME[s]).slice(0, 24), token: p.bot ? `bot-${this.code}-${s}` : p.token, connected: !!p.bot };
      this.heroes[s] = null;
    }
    for (const s of SIDES) {
      this.assignHero(s, sides[s].hero);
      const cmd = this.units.find(u => u.side === s && u.type === 'comandante');
      const from = sides[s].units?.find(x => x.id === cmd?.cid);
      if (from) cmd.men = [...from.men];
    }
    this.campaign = campaign;
    this.phase = 'playing';
    this.addLog(`${HEROES[this.heroes.red].name} attacca ${HEROES[this.heroes.blue].name} ${campaign.place}: gli eserciti sono schierati.`, 'turn');
    this.addLog(`La battaglia ha inizio! Turno 1: muove ${SIDE_NAME.red}.`, 'turn');
  }

  // Battaglia di allenamento: il giocatore (Rosso) contro il computer (Blu), eserciti scelti a piacere.
  // me = { name, token, hero, army: [tipi] }, foe = { hero, difficulty, army: [tipi] }
  setupTraining(me, foe) {
    const diff = DIFFICULTIES[foe.difficulty] ? foe.difficulty : DEFAULT_DIFFICULTY;
    const build = list => ['comandante', ...sanitizeArmy(list)].map((type, i) => ({ id: `t${i}`, type, men: Array(typeInfo(type).men).fill(typeInfo(type).hp) }));
    this.setupCampaignArmies({ red: { units: build(me.army) }, blue: { units: build(foe.army) } });
    this.players = { red: null, blue: null };
    this.heroes = { red: null, blue: null };
    this.training = { difficulty: diff };
    const D = DIFFICULTIES[diff];
    if (D.hit || D.ac || D.init) this.sideEffects.blue.training = { name: D.name, hit: D.hit, ac: D.ac, init: D.init };
    this.join(me.name, me.token, me.hero);
    const enemyHero = foe.hero && foe.hero !== this.heroes.red ? foe.hero : null;
    this.addBot(enemyHero ?? HERO_IDS.filter(h => h !== this.heroes.red)[Math.floor(Math.random() * (HERO_IDS.length - 1))]);
    this.log = this.log.filter(l => l.kind !== 'turn');
    this.addLog(`Allenamento contro il computer, difficoltà ${D.name}: ${D.description}`, 'turn');
    this.addLog(`La battaglia ha inizio! Turno 1: muove ${SIDE_NAME.red}.`, 'turn');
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
      case 'order': return this.order(side, a.tactic, a.unitIds ?? (a.unitId ? [a.unitId] : null));
      case 'battle': return this.battle(side, a.unitIds);
      case 'formation': return this.formation(side, a.formation, a.unitIds);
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

  // Attacco all'esercito nemico (battaglia campale, regole in shared/battle.js).
  // unitIds: plotoni che attaccano (gruppo selezionato); omesso = tutto l'esercito.
  battle(side, unitIds, rand = Math.random) {
    this.check(side);
    let list = this.units.filter(u => u.side === side && aliveMen(u) > 0 && !u.attacked);
    if (unitIds?.length) list = list.filter(u => unitIds.includes(u.id));
    if (!list.length) throw new Error('Nessun plotone può attaccare: hanno già combattuto in questo turno');
    if (!this.units.some(u => u.side !== side && aliveMen(u) > 0)) throw new Error('Nessun nemico in campo');
    const whole = list.length === this.units.filter(u => u.side === side && aliveMen(u) > 0).length;
    // i fanti e i cavalieri avanzano verso il nemico; gli arcieri tirano da dove sono
    for (const u of list) {
      if (u.moved || u.type === 'arciere') continue;
      const h = advanceHex(this.map, this.units, u, this.opts());
      if (h) { u.col = h.col; u.row = h.row; }
    }
    // un gruppo affronta solo i plotoni nemici che ha di fronte (il più vicino a ciascuno)
    let defenderIds = null;
    if (!whole) {
      const foes = this.units.filter(u => u.side !== side && aliveMen(u) > 0 && !commanderProtected(u, this.units));
      if (!foes.length) throw new Error('Nessun nemico attaccabile');
      defenderIds = [...new Set(list.map(a => foes.slice().sort((x, y) => distance(a, x) - distance(a, y) || Math.abs(a.row - x.row) - Math.abs(a.row - y.row))[0].id))];
    }
    const r = resolveLineBattle(this.units, {
      attackerSide: side, attackerIds: whole ? null : list.map(u => u.id), defenderIds, heroes: this.heroes, sideEffects: this.sideEffects,
      ctxFor: (a, d) => this.combatCtx(a, d), rand,
    });
    for (const u of list) { u.moved = true; u.attacked = true; delete u.effects.attackBonus; delete u.effects.rangeBonus; }
    // la riserva che è entrata in battaglia ora fa parte della prima linea
    for (const p of r.platoons) { const u = this.unit(p.id); if (u.role === 'reserve') u.role = 'front'; }
    const I = r.initiative;
    const who = whole ? 'tutto l\'esercito' : list.length === 1 ? typeName(list[0].type) : `${list.length} plotoni`;
    this.addLog(`${SIDE_NAME[side]} attacca l'esercito nemico con ${who}!` + (defenderIds ? ` Rispondono ${defenderIds.length} plotoni nemici.` : ''), 'combat');
    this.addLog(`Iniziativa: Rosso ${I.red.roll}${I.red.bonus ? `+${I.red.bonus}` : ''}=${I.red.total}, Blu ${I.blue.roll}${I.blue.bonus ? `+${I.blue.bonus}` : ''}=${I.blue.total}` +
      `${I.rerolls ? ` (${I.rerolls} spareggi)` : ''} — ${SIDE_NAME[I.first]} ha +1 al colpire nel primo scontro.`, 'combat');
    for (const c of r.clashes) {
      const L = c.losses;
      this.addLog(`Scontro ${c.n}: Rosso ${L.red.dead} morti, ${L.red.wounded} feriti · Blu ${L.blue.dead} morti, ${L.blue.wounded} feriti.`, 'combat');
    }
    const lost = s => r.end[s].dead - r.start[s].dead;
    this.addLog(`Esito: Rosso perde ${lost('red')} uomini, Blu ${lost('blue')}` + (r.winner ? ` — giornata favorevole a ${SIDE_NAME[r.winner]}.` : ' — esito incerto.'), 'combat');
    r.turn = this.turn;
    this.battles[side]++;
    this.lastBattle = { ...r, clashes: r.clashes.map(({ phases, ...c }) => ({ ...c, phases: phases.map(({ rolls, ...p }) => p) })) };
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

  // Schieramento: i plotoni scelti (o tutto l'esercito) si dispongono sul campo secondo
  // lo schieramento e ne prendono il ruolo (prima linea, ala, retrovie, riserva).
  // Schierarsi prende il movimento del turno; nello stesso turno ci si può rischierare.
  formation(side, id, unitIds) {
    this.check(side);
    const F = FORMATIONS[id];
    if (!F) throw new Error('Schieramento sconosciuto');
    let list = this.units.filter(u => u.side === side && aliveMen(u) > 0);
    if (unitIds?.length) list = list.filter(u => unitIds.includes(u.id));
    const free = list.filter(u => !u.attacked && (!u.moved || u.formedTurn === this.turn));
    if (!free.length) throw new Error('Questi plotoni hanno già mosso o combattuto in questo turno');
    for (const p of placeFormation(this.map, this.units, free, id)) {
      const u = this.unit(p.id);
      Object.assign(u, { col: p.col, row: p.row, role: p.role, formation: id, moved: true, formedTurn: this.turn });
    }
    const who = !unitIds?.length ? 'l\'esercito' : free.length === 1 ? typeName(free[0].type) : `${free.length} plotoni`;
    this.addLog(`${SIDE_NAME[side]} schiera ${who} ${F.name.toLowerCase()}${free.length < list.length ? ` (${list.length - free.length} plotoni hanno già mosso)` : ''}.`, 'order');
    return null;
  }

  // Tattiche di battaglia: ordine a un plotone (unitId) o a tutto l'esercito (unitId omesso)
  // Tattiche: ordine a un gruppo di plotoni (unitIds) o a tutto l'esercito (null).
  // «Attacca» = attacco all'esercito nemico con le regole della battaglia campale.
  order(side, tactic, unitIds) {
    this.check(side);
    if (tactic === 'attacca' || tactic === 'battaglia') return this.battle(side, unitIds);
    if (!TACTICS[tactic]) throw new Error('Tattica sconosciuta');
    const list = unitIds?.length ? unitIds.map(id => this.check(side, id)) : this.units.filter(u => u.side === side && aliveMen(u) > 0);
    let acted = 0;
    for (const u of list) {
      if (u.moved) continue;
      const h = tactic === 'ritirati' ? retreatHex(this.map, this.units, u, this.opts()) : advanceHex(this.map, this.units, u, this.opts());
      if (h) { u.col = h.col; u.row = h.row; acted++; }
      u.moved = true;
      if (tactic === 'ritirati') u.attacked = true;
    }
    const who = !unitIds?.length ? 'tutto l\'esercito' : list.length === 1 ? typeName(list[0].type) : `${list.length} plotoni`;
    this.addLog(`${SIDE_NAME[side]} ordina «${TACTICS[tactic].name}» a ${who}${acted ? '' : ' (nessuna azione possibile)'}.`, 'order');
    return null;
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
        this.endReason = cmd && aliveMen(cmd) === 0 ? 'commander' : 'army';
        this.addLog(`Vittoria dell'esercito ${SIDE_NAME[this.winner]}!`, 'victory');
        return;
      }
    }
  }

  toJSON() { const { botPending, ...rest } = this; return rest; }
  static fromJSON(d) {
    const g = Object.assign(Object.create(Game.prototype), d);
    for (const s of SIDES) if (g.players[s] && g.bot !== s) g.players[s].connected = false;
    return g;
  }

  publicState() {
    return {
      code: this.code, scenario: this.scenario, seed: this.seed, deployment: this.deployment,
      phase: this.phase, turn: this.turn, active: this.active, winner: this.winner,
      players: Object.fromEntries(SIDES.map(s => [s, this.players[s] && { name: this.players[s].name, connected: this.players[s].connected }])),
      units: this.units, hands: this.hands,
      heroes: this.heroes, heroUsed: this.heroUsed, sideEffects: this.sideEffects,
      lastBattle: this.lastBattle, bot: this.bot ?? null, battles: this.battles, endReason: this.endReason, log: this.log.slice(-80),
      campaign: this.campaign ? { code: this.campaign.code, place: this.campaign.place } : null,
      training: this.training ?? null,
    };
  }
}
