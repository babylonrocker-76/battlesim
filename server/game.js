// Stato e logica autoritativa di una partita.
import { generateMap, SCENARIOS } from '../shared/scenarios.js';
import { DEFAULT_ARMY, typeInfo, typeName, unitInfo } from '../shared/troops.js';
import { HEROES, HERO_IDS, auraFor, heroAttackMods, heroDefenseMods } from '../shared/heroes.js';
import { terrainInfo } from '../shared/terrain.js';
import { DEPLOYMENTS } from '../shared/deployments.js';
import { TACTICS, pickTarget, advanceHex, retreatHex } from '../shared/tactics.js';
import { SPECIAL_CARDS, HAND_SIZE, randomCard } from '../shared/specialCards.js';
import { resolveAttack, aliveMen, rollDice, commanderProtected } from '../shared/combat.js';
import { resolveLineBattle } from '../shared/battle.js';
import { reachable, attackTargets, unitAt } from '../shared/rules.js';
import { distance } from '../shared/hex.js';
import { DIFFICULTIES, DEFAULT_DIFFICULTY, sanitizeArmy } from '../shared/training.js';
import { FORMATIONS, placeFormation, botFormation } from '../shared/formations.js';
import { ENGINES, SIEGE_RULES, provisionDays, wallsAC, assaultFrontage, pickAssaultParty, campCostOf } from '../shared/siege.js';

const RAIDERS = ['cavalleria_leggera', 'cavalleria_pesante'];

const SIDES = ['red', 'blue'];
// assedio: valori PROVVISORI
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
    this.stage = 'facing';   // fasi della battaglia: facing → deploy → prepare → (scontro) → facing
    this.pending = null;
    this.createdAt = Date.now();
    this.setupArmies();
  }

  addLog(text, kind = 'info') {
    // nella campagna della crociata la moneta è il bisante
    if (this.campaign?.theatre === 'crociata') text = text.replace(/fiorini/g, 'bisanti').replace(/fiorino/g, 'bisante');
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
      this.hands[side] = []; // le carte si guadagnano vincendo gli scontri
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

  // turno del computer: dà battaglia (le scelte delle fasi 3 e 4 le fa botChoices)
  playBot() {
    const side = this.active;
    if (!this.isBot(side) || this.phase !== 'playing' || (this.stage ?? 'facing') !== 'facing') return null;
    this.botResult = null;
    if (this.siege) {
      const men = x => this.units.filter(u => u.side === x && aliveMen(u) > 0).reduce((a, u) => a + aliveMen(u), 0);
      const foe = side === 'red' ? 'blue' : 'red';
      const S = this.siege;
      if (side === S.attacker) {
        // assalta quando ha le macchine giuste, quando la fame li ha indeboliti o se è molto più forte
        const ready = S.built.includes('torre') || S.built.includes('ariete') && (S.built.includes('catapulta') || S.breach);
        const go = men(side) >= men(foe) * 2 || (ready && men(side) >= men(foe) * 1.3) || (S.turns > S.provisions && men(side) >= men(foe));
        // troppo pochi per sperare: si leva il campo prima che fame e diserzioni finiscano l'esercito
        if (!go && men(side) < men(foe) * 1.2) { this.liftSiege(side); return null; }
        if (!go) {
          const next = ['ariete', 'catapulta', 'torre', 'trabucco'].find(e => !S.built.includes(e) && S.building?.engine !== e && ENGINES[e].cost <= S.gold);
          if (next && !S.building) this.build(side, next); else this.endTurn(side);
          return null;
        }
      } else if (men(side) < men(foe) * 0.9) {
        // sortita generale solo se se la sente; altrimenti a volte esce la cavalleria contro i lavori
        const riders = this.units.some(u => u.side === side && aliveMen(u) > 0 && RAIDERS.includes(u.type));
        if (riders && S.building && Math.random() < 0.5) { try { this.raid(side); const r = this.botResult; this.botResult = null; return r; } catch { /* nulla */ } }
        this.endTurn(side); return null;
      }
    }
    try { this.challenge(side); } catch { this.endTurn(side); return null; }
    const r = this.botResult; this.botResult = null;
    return r;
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
    for (const s of SIDES) this.hands[s] = (sides[s].cards ?? []).slice(0, HAND_SIZE).map((card, i) => ({ uid: `${s}-k${i}`, card }));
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
    if ((this.stage ?? 'facing') !== 'facing' && !['deploy', 'prepare', 'refuge', 'siege'].includes(a.type)) throw new Error('La battaglia è iniziata: completa la fase in corso');
    if (['card', 'hero', 'attack', 'battle'].includes(a.type)) throw new Error('Carte e poteri si usano dopo «Dai battaglia», nella fase Potere o carta');
    if (a.type === 'order' && (a.tactic === 'attacca' || a.tactic === 'battaglia')) return this.challenge(side);
    switch (a.type) {
      case 'move': return this.move(side, a.unitId, a.col, a.row);
      case 'attack': return this.attack(side, a.unitId, a.targetId);
      case 'card': return this.playCard(side, a.cardUid, a.unitId);
      case 'endTurn': return this.endTurn(side);
      case 'hero': return this.useHero(side);
      case 'order': return this.order(side, a.tactic, a.unitIds ?? (a.unitId ? [a.unitId] : null));
      case 'battle': return this.battle(side, a.unitIds);
      case 'formation': return this.formation(side, a.formation, a.unitIds);
      case 'challenge': return this.challenge(side);
      case 'deploy': return this.chooseDeploy(side, a.formation);
      case 'prepare': return this.choosePrepare(side, a);
      case 'refuge': return this.chooseRefuge(side, a.choice);
      case 'siege': return this.chooseSiege(side, a.choice);
      case 'build': return this.build(side, a.engine);
      case 'raid': return this.raid(side);
      case 'lift': return this.liftSiege(side);
      default: throw new Error('Azione sconosciuta');
    }
  }

  move(side, unitId, col, row) {
    const u = this.check(side, unitId);
    if (u.walls) throw new Error('Il plotone è assediato dietro le mura: per uscire fai una sortita (Dai battaglia)');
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
    // dietro le mura conta il bonus delle mura (regole d'assedio), non quello del terreno
    const terr = x => x.walls ? 'grass' : this.map.terrain[x.row * this.map.cols + x.col];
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
  battle(side, unitIds, rand = Math.random, opts = {}) {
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
    let defenderIds = opts.defenderIds ?? null;
    if (!whole && !defenderIds) {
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
    if (list.some(u => u.walls)) throw new Error('Dietro le mura non ci si schiera: per uscire fai una sortita (Dai battaglia)');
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

  // ------------------------------------------------------------ BATTAGLIA IN 5 FASI
  // 1. facing  : gli eserciti si fronteggiano; il giocatore di turno può manovrare
  // 2. challenge: il giocatore di turno sceglie «Dai battaglia»
  // 3. deploy  : ciascuno sceglie lo schieramento (scelte segrete, rivelate insieme)
  // 4. prepare : ciascuno può usare il potere dell'eroe O giocare una carta (segreto)
  // 5. scontro : battaglia campale con tutti i plotoni, poi il turno passa
  drawCard(side) {
    const hand = this.hands[side];
    if (hand.length >= HAND_SIZE) return false;
    hand.push({ uid: `${side}-w${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}`, card: randomCard() });
    return true;
  }

  isBot(side) { return side === this.bot || !!this.bots?.includes(side); }

  challenge(side) {
    this.check(side);
    if ((this.stage ?? 'facing') !== 'facing') throw new Error('La battaglia è già stata dichiarata');
    if (!this.units.some(u => u.side !== side && aliveMen(u) > 0)) throw new Error('Nessun nemico in campo');
    const foe = side === 'red' ? 'blue' : 'red';
    this.pending = { challenger: side, deploy: {}, prepare: {} };
    if (this.siege && side === this.siege.attacker) {
      // assalto alle mura: i difensori combattono dalle mura, senza scegliere lo schieramento
      const b = this.siege.built.map(e => ENGINES[e].name.toLowerCase());
      this.addLog(`${SIDE_NAME[side]} va all'assalto delle mura${b.length ? ` con ${b.join(', ')}` : ' con le sole scale'}!`, 'turn');
      return this.startAssault(side);
    } else if (this.siege && side === this.siege.defender) {
      this.sortie(side);
    } else if (this.hasWalls() && foe === this.wallsOwner()) {
      this.stage = 'refuge';
      this.addLog(`${SIDE_NAME[side]} dà battaglia sotto le mura! ${SIDE_NAME[foe]} sceglie se combattere in campo o ritirarsi dietro le mura.`, 'turn');
      this.botChoices();
      return null;
    } else this.addLog(`${SIDE_NAME[side]} dà battaglia! Ciascuno sceglie lo schieramento.`, 'turn');
    this.stage = 'deploy';
    this.botChoices();
    return null;
  }

  // ------------------------------------------------------------ MURA E ASSEDIO
  // Nelle mappe con mura (città murata, castello) le mura sono del Blu (nella campagna
  // il Blu è chi si difende). Se il Rosso gli dà battaglia, il Blu può ritirarsi dietro
  // le mura; allora il Rosso sceglie: assalto alle mura subito, oppure assedio.
  hasWalls() { return this.scenario === 'citta_murata' || this.scenario === 'castello'; }
  wallsOwner() { return 'blue'; }

  chooseRefuge(side, choice) {
    this.checkStage(side, 'refuge');
    if (side === this.pending.challenger) throw new Error('Decide chi difende le mura');
    if (!['field', 'walls'].includes(choice)) throw new Error('Scelta non valida');
    const att = this.pending.challenger;
    if (choice === 'field') {
      this.addLog(`${SIDE_NAME[side]} accetta la battaglia in campo aperto.`, 'turn');
      this.stage = 'deploy';
    } else {
      this.retreatInside(side);
      const days = provisionDays(this.scenario, this.campaign?.citySize, this.units.filter(u => u.side === side).reduce((a, u) => a + aliveMen(u), 0));
      this.siege = { attacker: att, defender: side, turns: 0, days, provisions: Math.ceil(days / SIEGE_RULES.daysPerTurn), built: [...new Set((this.campaign?.engines?.[att] ?? []).filter(e => ENGINES[e]))], burned: [], building: null, shots: 0, breach: false, sick: 0, starved: 0, bombarded: 0,
        ac: wallsAC(this.scenario), camp: 0, deserted: 0,
        gold: this.campaign ? (this.campaign.gold?.[att] ?? 0) : SIEGE_RULES.warChest, spent: 0 };
      this.addLog(`${SIDE_NAME[side]} si ritira dietro le mura! ${SIDE_NAME[att]} sceglie: assalto alle mura o assedio.`, 'turn');
      if (this.siege.built.length) this.addLog(`${SIDE_NAME[att]} ha già con sé: ${this.siege.built.map(e => ENGINES[e].name.toLowerCase()).join(', ')}.`, 'order');
      this.stage = 'siegeChoice';
    }
    this.botChoices();
    return null;
  }

  chooseSiege(side, choice) {
    this.checkStage(side, 'siegeChoice');
    if (side !== this.pending.challenger) throw new Error('Decide chi attacca');
    if (!['assault', 'siege'].includes(choice)) throw new Error('Scelta non valida');
    const foe = side === 'red' ? 'blue' : 'red';
    if (choice === 'assault') {
      this.addLog(`${SIDE_NAME[side]} ordina l'assalto alle mura!`, 'turn');
      return this.startAssault(side);
    }
    this.addLog(`${SIDE_NAME[side]} pone l'assedio: i difensori hanno viveri per circa ${this.siege.days} giorni (${this.siege.provisions} turni da ${SIEGE_RULES.daysPerTurn} giorni). Le macchine d'assedio si pagano: in cassa ${this.siege.gold} fiorini.`, 'turn');
    this.stage = 'facing'; this.pending = null;
    this.endTurn(side);
    return null;
  }

  // l'assediante mette i carpentieri al lavoro su una macchina (e passa il turno)
  build(side, engine) {
    this.check(side);
    const S = this.siege;
    if (!S || side !== S.attacker) throw new Error('Le macchine si costruiscono solo durante un assedio');
    if ((this.stage ?? 'facing') !== 'facing') throw new Error('Completa prima la fase in corso');
    if (!ENGINES[engine]) throw new Error('Macchina sconosciuta');
    if (S.built.includes(engine)) throw new Error(`${ENGINES[engine].name}: è già pronta`);
    if (S.building && S.building.engine !== engine) throw new Error(`I carpentieri stanno già costruendo: ${ENGINES[S.building.engine].name.toLowerCase()}`);
    if (!S.building) {
      const cost = ENGINES[engine].cost;
      if (S.gold < cost) throw new Error(`${ENGINES[engine].name}: costa ${cost} fiorini, in cassa ne hai ${S.gold}`);
      S.gold -= cost; S.spent += cost;
      S.building = { engine, left: ENGINES[engine].turns };
      this.addLog(`${SIDE_NAME[side]} paga ${cost} fiorini e costruisce: ${ENGINES[engine].name.toLowerCase()} (pronta fra ${ENGINES[engine].turns} ${ENGINES[engine].turns === 1 ? 'turno' : 'turni'}).`, 'order');
    }
    return this.endTurn(side);
  }

  // esagoni dietro le mura, dal cuore della fortezza verso l'esterno
  insideHexes() {
    const { cols, rows, terrain } = this.map, out = [];
    const core = this.scenario === 'castello' ? ['castle'] : ['city'];
    const T = (c, r) => terrain[r * cols + c];
    const coreHexes = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const t = T(c, r);
      if (core.includes(t)) coreHexes.push({ col: c, row: r });
      if (['castle', 'city', 'gate', 'wall'].includes(t)) out.push({ col: c, row: r, wall: t === 'wall' || t === 'gate' });
    }
    const mid = { col: Math.round(coreHexes.reduce((a, h) => a + h.col, 0) / coreHexes.length), row: Math.round(coreHexes.reduce((a, h) => a + h.row, 0) / coreHexes.length) };
    return out.sort((a, b) => distance(a, mid) - distance(b, mid));
  }

  retreatInside(side) {
    const taken = new Set(this.units.filter(u => u.side !== side && aliveMen(u) > 0).map(u => `${u.col},${u.row}`));
    const spots = this.insideHexes().filter(h => !taken.has(`${h.col},${h.row}`));
    // gli arcieri sulle mura, gli altri all'interno (il comandante nel cuore)
    const list = this.units.filter(u => u.side === side && aliveMen(u) > 0)
      .sort((a, b) => (a.type === 'comandante' ? -1 : 0) - (b.type === 'comandante' ? -1 : 0));
    const used = new Set();
    for (const u of list) {
      const wantWall = u.type === 'arciere';
      const h = spots.find(x => !used.has(`${x.col},${x.row}`) && (x.wall === wantWall)) ?? spots.find(x => !used.has(`${x.col},${x.row}`));
      if (!h) break;
      used.add(`${h.col},${h.row}`);
      Object.assign(u, { col: h.col, row: h.row, walls: true, role: 'front', formation: 'linea', moved: true });
    }
  }

  // sortita: gli assediati escono e si schierano in linea davanti alle mura; l'assedio finisce
  sortie(side) {
    const list = this.units.filter(u => u.side === side && aliveMen(u) > 0);
    for (const u of list) u.walls = false;
    for (const p of placeFormation(this.map, this.units, list, 'linea')) Object.assign(this.unit(p.id), { col: p.col, row: p.row, role: p.role, formation: 'linea' });
    this.addLog(`${SIDE_NAME[side]} tenta la sortita! L'assedio è rotto: si combatte davanti alle mura.`, 'turn');
    this.lastSiege = this.siege;
    this.siege = null;
  }

  // assalto alle mura: combattono solo fanti e arcieri, un solo schieramento (Assalta / Difendi)
  startAssault(side) {
    const foe = side === 'red' ? 'blue' : 'red';
    if (!this.units.some(u => u.side === side && aliveMen(u) > 0 && !typeInfo(u.type).mounted)) throw new Error('All\'assalto delle mura vanno fanti e arcieri: non ne hai');
    this.pending = { challenger: side, deploy: { [side]: 'assault', [foe]: 'walls' }, prepare: {}, assault: true };
    for (const u of this.units) if (u.side === side && aliveMen(u) > 0 && !typeInfo(u.type).mounted) Object.assign(u, { role: 'front', formation: 'linea' });
    this.addLog('Schieramenti: chi assalta sale alle mura, chi difende tiene gli spalti; i cavalieri e i comandanti restano indietro. Ora poteri e carte.', 'order');
    this.stage = 'prepare';
    this.botChoices();
    return null;
  }

  // plotoni che salgono alle mura in questo assalto: pochi varchi, gli altri aspettano
  assaultFrontage() { return assaultFrontage(this.scenario, this.campaign?.citySize, this.siege); }
  assaultParty(side) {
    const foot = this.units.filter(u => u.side === side && aliveMen(u) > 0 && !typeInfo(u.type).mounted && !u.attacked);
    return pickAssaultParty(foot, this.assaultFrontage(), aliveMen);
  }

  // l'assediante rinuncia: toglie il campo e se ne va, la piazzaforte resta ai difensori
  liftSiege(side) {
    this.check(side);
    const S = this.siege;
    if (!S || side !== S.attacker) throw new Error('Toglie l\'assedio solo chi assedia');
    if ((this.stage ?? 'facing') !== 'facing') throw new Error('Completa prima la fase in corso');
    this.addLog(`${SIDE_NAME[side]} toglie l'assedio e leva il campo: le mura restano a ${SIDE_NAME[S.defender]}.`, 'victory');
    this.winner = S.defender;
    this.phase = 'ended';
    this.endReason = 'lifted';
    return null;
  }

  // sortita della cavalleria: i cavalieri escono, colpiscono gli assedianti e rientrano
  raid(side) {
    this.check(side);
    const S = this.siege;
    if (!S || side !== S.defender) throw new Error('La sortita della cavalleria si fa solo da assediati');
    if ((this.stage ?? 'facing') !== 'facing') throw new Error('Completa prima la fase in corso');
    const riders = this.units.filter(u => u.side === side && aliveMen(u) > 0 && RAIDERS.includes(u.type));
    if (!riders.length) throw new Error('Non hai cavalleria per la sortita');
    for (const u of riders) u.walls = false;
    for (const p of placeFormation(this.map, this.units, riders, 'linea')) Object.assign(this.unit(p.id), { col: p.col, row: p.row, role: 'front', formation: 'linea' });
    const foe = side === 'red' ? 'blue' : 'red';
    this.pending = { challenger: side, deploy: { [side]: 'keep' }, prepare: {}, raid: riders.map(u => u.id) };
    this.addLog(`${SIDE_NAME[side]}: la cavalleria esce dalle porte per una sortita! ${SIDE_NAME[foe]} sceglie come schierarsi.`, 'turn');
    this.stage = 'deploy';
    this.botChoices();
    return null;
  }

  // un turno d'assedio in più: lavori alle macchine, bombardamenti, viveri, fame, malattie, resa
  siegeTick(rand = Math.random) {
    const S = this.siege;
    S.turns++;
    const alive = x => this.units.filter(u => u.side === x && aliveMen(u) > 0);
    const troopsOf = x => { const l = alive(x), t = l.filter(u => u.type !== 'comandante'); return t.length ? t : l; };
    const kill = (u, n = 1) => { let k = 0; for (; k < n; k++) { const j = u.men.findIndex(h => h > 0); if (j < 0) break; u.men[j] = 0; } return k; };
    const notes = [];
    // lavori
    if (S.building) {
      S.building.left--;
      if (S.building.left <= 0) { S.built.push(S.building.engine); notes.push(`${ENGINES[S.building.engine].name} pronta`); S.building = null; }
    }
    // bombardamento delle macchine da lancio già pronte (dal turno dopo)
    let hit = 0;
    const shots = (S.built.includes('catapulta') ? 1 : 0) + (S.built.includes('trabucco') ? 2 : 0);
    for (let k = 0; k < shots; k++) { const l = troopsOf(S.defender); if (l.length) hit += kill(l[Math.floor(rand() * l.length)]); }
    if (hit) { S.bombarded += hit; notes.push(`il bombardamento uccide ${hit} ${hit === 1 ? 'difensore' : 'difensori'}`); }
    if (S.built.includes('trabucco') && ++S.shots >= 2 && !S.breach) { S.breach = true; notes.push('il trabucco apre una breccia nelle mura'); }
    // viveri e fame
    const daysLeft = Math.max(0, S.days - S.turns * SIEGE_RULES.daysPerTurn);
    if (S.turns <= S.provisions) {
      notes.push(daysLeft <= 0 ? 'i difensori consumano gli ultimi viveri' : `viveri per altri ${daysLeft} giorni`);
      // finché c'è da mangiare, dietro le mura i feriti guariscono
      let healed = 0;
      for (const u of alive(S.defender)) { const max = unitInfo(u).hp; u.men = u.men.map(h => { if (h > 0 && h < max) { healed++; return max; } return h; }); }
      if (healed) notes.push(`guariscono ${healed} ${healed === 1 ? 'difensore ferito' : 'difensori feriti'}`);
    }
    else {
      let lost = 0;
      for (const u of troopsOf(S.defender)) lost += kill(u);
      S.starved += lost;
      notes.push(`i viveri sono finiti: la fame uccide ${lost} ${lost === 1 ? 'difensore' : 'difensori'}`);
    }
    // vettovaglie del campo: si pagano a ogni turno, altrimenti i soldati disertano
    const camp = campCostOf(alive(S.attacker).reduce((n, u) => n + aliveMen(u), 0));
    if ((S.gold ?? 0) >= camp) { S.gold -= camp; S.spent = (S.spent ?? 0) + camp; S.camp = (S.camp ?? 0) + camp; notes.push(`vettovaglie del campo: ${camp} fiorini`); }
    else {
      let gone = 0;
      for (const u of troopsOf(S.attacker)) gone += kill(u);
      S.deserted = (S.deserted ?? 0) + gone;
      notes.push(`la cassa è vuota e mancano le vettovaglie: disertano ${gone} ${gone === 1 ? 'assediante' : 'assedianti'}`);
    }
    // malattie nel campo degli assedianti
    if (rand() < SIEGE_RULES.disease) {
      const l = troopsOf(S.attacker);
      if (l.length && kill(l[Math.floor(rand() * l.length)])) { S.sick++; notes.push('la dissenteria nel campo uccide 1 assediante'); }
    }
    this.addLog(`Assedio, giorno ${S.turns * SIEGE_RULES.daysPerTurn}: ${notes.join('; ')}.`, S.turns > S.provisions || hit ? 'combat' : 'order');
    // resa per fame
    if (S.turns - S.provisions >= SIEGE_RULES.surrenderAfter && this.phase === 'playing') {
      this.addLog(`${SIDE_NAME[S.defender]}, stremato dalla fame, apre le porte e si arrende!`, 'victory');
      for (const u of this.units) if (u.side === S.defender) u.men = u.men.map(() => 0);
    }
    this.checkVictory();
    if (this.phase === 'ended' && S.turns - S.provisions >= SIEGE_RULES.surrenderAfter) this.endReason = 'surrender';
  }

  // per la campagna: chi ha speso oro nelle macchine e quanti giorni è durato l'assedio
  siegeReport() {
    const S = this.siege ?? this.lastSiege;
    if (!S) return null;
    // macchine pronte e non distrutte: nella campagna passano al vincitore
    return { attacker: this.heroes[S.attacker], spent: S.spent ?? 0, days: S.turns * SIEGE_RULES.daysPerTurn, engines: [...(S.built ?? [])], burned: [...(S.burned ?? [])] };
  }

  checkStage(side, stage) {
    if (this.phase !== 'playing') throw new Error('La partita non è in corso');
    if (!SIDES.includes(side)) throw new Error('Gli spettatori non combattono');
    if (this.stage !== stage) throw new Error('Non è questa la fase della battaglia');
  }

  // fase 3: schieramento ('keep' = si resta come si è)
  chooseDeploy(side, formation) {
    this.checkStage(side, 'deploy');
    if (this.pending.deploy[side]) throw new Error('Hai già scelto lo schieramento');
    if (formation !== 'keep' && !FORMATIONS[formation]) throw new Error('Schieramento sconosciuto');
    this.pending.deploy[side] = formation;
    if (!SIDES.every(s => this.pending.deploy[s])) return null;
    for (const s of SIDES) {
      const f = this.pending.deploy[s];
      if (f === 'keep' || f === 'walls') continue;
      const list = this.units.filter(u => u.side === s && aliveMen(u) > 0);
      for (const p of placeFormation(this.map, this.units, list, f)) Object.assign(this.unit(p.id), { col: p.col, row: p.row, role: p.role, formation: f });
    }
    const fname = s => (this.pending.deploy[s] === 'keep' ? 'resta com\'è' : this.pending.deploy[s] === 'walls' ? 'sulle mura' : FORMATIONS[this.pending.deploy[s]].name.toLowerCase());
    this.addLog(`Schieramenti: Rosso ${fname('red')}, Blu ${fname('blue')}. Ora poteri e carte.`, 'order');
    this.stage = 'prepare';
    this.botChoices();
    return null;
  }

  // fase 4: { use: 'hero' | 'card' | 'none', cardUid, unitId }
  choosePrepare(side, a) {
    this.checkStage(side, 'prepare');
    if (this.pending.prepare[side]) throw new Error('Hai già fatto la tua scelta');
    const use = a.use ?? 'none';
    if (use === 'hero' && this.heroUsed[side]) throw new Error('Il potere dell\'eroe è già stato usato');
    if (use === 'hero' && !this.units.some(u => u.side === side && u.type === 'comandante' && aliveMen(u) > 0)) throw new Error('Il comandante non è in campo');
    if (use === 'card') this.validateCard(side, a.cardUid, a.unitId);
    if (!['hero', 'card', 'none'].includes(use)) throw new Error('Scelta non valida');
    this.pending.prepare[side] = { use, cardUid: a.cardUid ?? null, unitId: a.unitId ?? null };
    if (!SIDES.every(s => this.pending.prepare[s])) return null;
    return this.fight();
  }

  validateCard(side, cardUid, unitId) {
    const c = this.hands[side].find(x => x.uid === cardUid);
    if (!c) throw new Error('Carta non disponibile');
    const card = SPECIAL_CARDS[c.card];
    if (card.target !== 'unit') return card;
    const u = this.unit(unitId);
    if (!u || u.side !== side || aliveMen(u) === 0 && card.id !== 'cerusico') throw new Error('Scegli un tuo plotone per la carta');
    if (card.cavalryOnly && !unitInfo(u).mounted) throw new Error('Carta utilizzabile solo dalla cavalleria');
    if (card.archerOnly && u.type !== 'arciere') throw new Error('Carta utilizzabile solo dagli arcieri');
    return card;
  }

  // fase 5: si rivelano le scelte e si combatte
  fight() {
    const P = this.pending, side = P.challenger;
    const reveal = {};
    for (const s of SIDES) {
      const ch = P.prepare[s];
      const f = P.deploy[s];
      reveal[s] = { formation: f, use: ch.use };
      if (ch.use === 'hero') { reveal[s].text = this.applyHero(s); reveal[s].name = HEROES[this.heroes[s]].active.name; }
      if (ch.use === 'card') { const r = this.applyCard(s, ch.cardUid, ch.unitId); Object.assign(reveal[s], r); }
    }
    this.checkVictory();
    let result = null;
    const foe = side === 'red' ? 'blue' : 'red';
    if (P.assault && this.siege) {
      this.sideEffects[side].assault = this.siege;
      this.sideEffects[foe].walls = this.siege;
    }
    if (this.phase === 'playing') {
      for (const u of this.units) if (u.side === side) u.attacked = false;
      // nell'assalto la cavalleria dei difensori non serve sulle mura; nella sortita escono solo i cavalieri
      const foot = x => this.units.filter(u => u.side === x && aliveMen(u) > 0 && !typeInfo(u.type).mounted).map(u => u.id);
      const defenderIds = P.assault ? foot(foe) : null;
      if (P.assault && !defenderIds.length) {
        // nessun fante o arciere sugli spalti: le mura cadono senza combattere
        result = null;
      } else result = this.battle(side, P.assault ? this.assaultParty(side).map(u => u.id) : P.raid ?? null, Math.random, { defenderIds });
    }
    if (this.phase === 'playing' && P.assault && (!result || !this.units.some(u => u.side === foe && aliveMen(u) > 0 && !typeInfo(u.type).mounted))) {
      // spalti sguarniti: le mura sono espugnate, chi resta dentro si arrende
      this.addLog(`Nessuno difende più gli spalti: ${SIDE_NAME[side]} espugna le mura e ${SIDE_NAME[foe]} si arrende!`, 'victory');
      for (const u of this.units) if (u.side === foe) u.men = u.men.map(() => 0);
      this.checkVictory();
      if (this.phase === 'ended') this.endReason = 'walls';
    }
    if (result) {
      if (P.assault) result.formations = {
        [side]: { id: 'assalta', name: 'Assalta', icon: '🪜', notes: ['solo fanti e arcieri salgono alle mura', `salgono ${this.assaultFrontage()} plotoni di fanti alla volta`, ...(this.siege?.built.length ? this.siege.built.map(e => `${ENGINES[e].name}: ${ENGINES[e].short}`) : []), ...(this.siege?.built.includes('torre') ? [] : ['le scale: −2 al colpire nel 1° scontro, −1 dopo'])] },
        [foe]: { id: 'difendi', name: 'Difendi', icon: '🏰', notes: ['solo fanti e arcieri sugli spalti', 'dietro le mura: CA più alta', 'arcieri: tiro dall\'alto', ...(this.siege && this.siege.turns > this.siege.provisions ? ['affamati: −1 al colpire'] : [])] },
      };
      result.reveal = reveal;
      if (P.raid) {
        result.raid = { side, burned: null };
        const S = this.siege;
        if (result.winner === side && S?.building) {
          result.raid.burned = S.building.engine;
          this.addLog(`La sortita incendia ${ENGINES[S.building.engine].name.toLowerCase()} in costruzione!`, 'combat');
          (S.burned ??= []).push(S.building.engine); S.building = null;
        } else if (result.winner === side && S?.built.length) {
          // niente in costruzione: brucia una macchina già pronta
          const e = S.built.splice(Math.floor(Math.random() * S.built.length), 1)[0];
          result.raid.burned = e; (S.burned ??= []).push(e);
          this.addLog(`La sortita incendia ${ENGINES[e].name.toLowerCase()}!`, 'combat');
        }
        if (this.phase === 'playing') { this.retreatInside(side); this.addLog(`I cavalieri ${SIDE_NAME[side] === 'Rosso' ? 'rossi' : 'blu'} rientrano dietro le mura.`, 'combat'); }
      }
      if (P.assault) result.assault = { frontage: this.assaultFrontage(), built: [...(this.siege?.built ?? [])], breach: !!this.siege?.breach, defender: foe, turns: this.siege?.turns ?? 0, hungry: (this.siege?.turns ?? 0) > (this.siege?.provisions ?? 99) };
      // chi vince lo scontro trova una carta bonus sul campo
      if (result.winner && this.drawCard(result.winner)) {
        result.cardWon = { side: result.winner, card: this.hands[result.winner].at(-1).card };
        this.addLog(`${SIDE_NAME[result.winner]} trova sul campo la carta «${SPECIAL_CARDS[result.cardWon.card].name}».`, 'card');
      }
      if (this.lastBattle) Object.assign(this.lastBattle, { reveal, assault: result.assault, raid: result.raid, cardWon: result.cardWon });
    }
    // gli effetti valgono solo per questa battaglia
    for (const s of SIDES) {
      for (const k of ['cavalryCharge', 'ambush', 'ambushDefense', 'reserves', 'surprise', 'battleCry', 'forcedMarch', 'assault', 'walls']) delete this.sideEffects[s][k];
      for (const u of this.units) if (u.side === s) { delete u.effects.attackBonus; delete u.effects.acBonus; delete u.effects.rangeBonus; }
    }
    this.stage = 'facing';
    this.pending = null;
    if (this.phase === 'playing') this.endTurn(side);
    return result;
  }

  applyCard(side, cardUid, unitId) {
    const card = this.validateCard(side, cardUid, unitId);
    const hand = this.hands[side];
    hand.splice(hand.findIndex(c => c.uid === cardUid), 1);
    const u = card.target === 'unit' ? this.unit(unitId) : null;
    const fx = this.sideEffects[side];
    let extra = '';
    switch (card.id) {
      case 'carica': u.effects.attackBonus = (u.effects.attackBonus ?? 0) + 3; break;
      case 'pioggia_frecce': u.effects.attackBonus = (u.effects.attackBonus ?? 0) + 2; break;
      case 'muro_scudi': u.effects.acBonus = (u.effects.acBonus ?? 0) + 2; break;
      case 'grido': fx.battleCry = true; break;
      case 'marcia_forzata': fx.forcedMarch = true; break;
      case 'cerusico': {
        const info = unitInfo(u);
        let pts = rollDice('2d6');
        extra = ` (+${pts} PV)`;
        for (let j = 0; j < u.men.length && pts > 0; j++) if (u.men[j] > 0 && u.men[j] < info.hp) { const d = Math.min(pts, info.hp - u.men[j]); u.men[j] += d; pts -= d; }
        const dead = u.men.findIndex(h => h === 0);
        if (pts > 0 && dead >= 0) u.men[dead] = Math.min(info.hp, pts);
        break;
      }
    }
    this.addLog(`${SIDE_NAME[side]} gioca «${card.name}»${u ? ` su ${typeName(u.type)}` : ''}${extra}.`, 'card');
    return { card: card.id, name: card.name, icon: card.icon, unitType: u?.type ?? null, text: card.text + extra };
  }

  // potere dell'eroe nella fase 4 (effetti per la battaglia imminente)
  applyHero(side) {
    const hero = HEROES[this.heroes[side]];
    const cmd = this.units.find(u => u.side === side && u.type === 'comandante');
    const fx = this.sideEffects[side];
    let extra = '';
    switch (hero.kit ?? hero.id) {
      case 'bande_nere': fx.cavalryCharge = true; break;
      case 'acuto': fx.ambush = true; fx.ambushDefense = true; break;
      case 'braccio': fx.reserves = true; break;
      case 'alberico': fx.cavalryCharge = true; break;
      case 'federico': fx.surprise = true; break;
      case 'piccinino': fx.ambush = true; fx.ambushDefense = true; fx.battleCry = true; break;
      case 'gattamelata': fx.surprise = true; break;
      case 'sforza': {
        fx.reserves = true;
        const n = [0, 1].filter(() => this.drawCard(side)).length;
        if (n) extra = ` (${n} nuove carte)`;
        break;
      }
      case 'colleoni': {
        const hits = [];
        for (const e of this.units) {
          if (e.side === side || aliveMen(e) === 0 || distance(e, cmd) > 6) continue;
          const ac = unitInfo(e).armorClass + terrainInfo(this.map.terrain[e.row * this.map.cols + e.col]).defense;
          let killed = 0;
          for (let i = 0; i < 4; i++) {
            const d20 = 1 + Math.floor(Math.random() * 20);
            if (d20 === 20 || (d20 !== 1 && d20 + 3 >= ac)) {
              const j = e.men.findIndex(h => h > 0);
              if (j >= 0) { e.men[j] = Math.max(0, e.men[j] - rollDice('1d8')); if (!e.men[j]) killed++; }
            }
          }
          if (killed) hits.push(`${typeName(e.type)} −${killed}`);
        }
        extra = hits.length ? `: ${hits.join(', ')}` : ': nessun caduto';
        break;
      }
    }
    this.heroUsed[side] = true;
    this.addLog(`${hero.name} usa «${hero.active.name}»${extra}!`, 'hero');
    return hero.active.text + extra;
  }

  // scelte del computer nelle fasi 3 e 4
  botChoices() {
    for (const s of SIDES) {
      if (!this.isBot(s) || this.phase !== 'playing') continue;
      const foe = s === 'red' ? 'blue' : 'red';
      const easy = this.training && DIFFICULTIES[this.training.difficulty]?.piecemeal;
      const men = x => this.units.filter(u => u.side === x && aliveMen(u) > 0).reduce((a, u) => a + aliveMen(u), 0);
      if (this.stage === 'refuge' && s !== this.pending.challenger) {
        this.chooseRefuge(s, men(s) < men(foe) * 0.9 ? 'walls' : 'field');
      } else if (this.stage === 'siegeChoice' && s === this.pending.challenger) {
        this.chooseSiege(s, men(s) >= men(foe) * 2 ? 'assault' : 'siege');
      } else if (this.stage === 'deploy' && !this.pending.deploy[s]) {
        const f = easy ? 'linea' : botFormation(this.units.filter(u => u.side === s), this.units.filter(u => u.side === foe));
        this.chooseDeploy(s, f);
      } else if (this.stage === 'prepare' && !this.pending.prepare[s]) {
        const r = this.chooseBotPrepare(s, easy);
        if (r) this.botResult = r;
      }
    }
  }

  chooseBotPrepare(side, easy) {
    const own = this.units.filter(u => u.side === side && aliveMen(u) > 0);
    const cmdAlive = own.some(u => u.type === 'comandante');
    if (easy) return this.choosePrepare(side, { use: 'none' });
    if (!this.heroUsed[side] && cmdAlive && (this.battles[side] >= 1 || Math.random() < 0.5)) return this.choosePrepare(side, { use: 'hero' });
    const hand = this.hands[side];
    const pick = (id, f) => { const c = hand.find(x => x.card === id); const u = f ? own.filter(f).sort((a, b) => aliveMen(b) - aliveMen(a))[0] : null; return c && (!f || u) ? { use: 'card', cardUid: c.uid, unitId: u?.id } : null; };
    const hurt = own.filter(u => u.type !== 'comandante' && u.men.some(h => h < unitInfo(u).hp)).sort((a, b) => aliveMen(a) - aliveMen(b))[0];
    const choice = pick('carica', u => unitInfo(u).mounted && u.type !== 'comandante') ?? pick('marcia_forzata') ?? pick('grido')
      ?? pick('pioggia_frecce', u => u.type === 'arciere') ?? pick('muro_scudi', u => u.type !== 'comandante')
      ?? (hurt ? (c => c && { use: 'card', cardUid: c.uid, unitId: hurt.id })(hand.find(x => x.card === 'cerusico')) : null);
    return this.choosePrepare(side, choice ?? { use: 'none' });
  }

  // Tattiche di battaglia: ordine a un plotone (unitId) o a tutto l'esercito (unitId omesso)
  // Tattiche: ordine a un gruppo di plotoni (unitIds) o a tutto l'esercito (null).
  // «Attacca» = attacco all'esercito nemico con le regole della battaglia campale.
  order(side, tactic, unitIds) {
    this.check(side);
    if (tactic === 'attacca' || tactic === 'battaglia') return this.battle(side, unitIds);
    if (!TACTICS[tactic]) throw new Error('Tattica sconosciuta');
    const list = (unitIds?.length ? unitIds.map(id => this.check(side, id)) : this.units.filter(u => u.side === side && aliveMen(u) > 0)).filter(u => !u.walls);
    if (!list.length) throw new Error('L\'esercito è assediato dietro le mura: per uscire fai una sortita (Dai battaglia)');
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
    switch (hero.kit ?? hero.id) {
      case 'bande_nere': fx.cavalryCharge = true; break;
      case 'acuto': fx.ambush = true; fx.ambushDefense = true; break;
      case 'braccio': fx.reserves = true; break;
      case 'alberico': fx.cavalryCharge = true; break;
      case 'federico': fx.surprise = true; break;
      case 'piccinino': fx.ambush = true; fx.ambushDefense = true; fx.battleCry = true; break;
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
    if (this.siege && this.active === this.siege.attacker && this.phase === 'playing') this.siegeTick();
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
      stage: this.stage ?? 'facing', siege: this.siege ?? null, hasWalls: this.hasWalls(),
      pending: this.pending ? { challenger: this.pending.challenger, assault: !!this.pending.assault, raid: !!this.pending.raid,
        deploy: Object.fromEntries(SIDES.map(x => [x, !!this.pending.deploy[x]])), prepare: Object.fromEntries(SIDES.map(x => [x, !!this.pending.prepare[x]])) } : null,
      lastBattle: this.lastBattle, bot: this.bot ?? null, battles: this.battles, endReason: this.endReason, log: this.log.slice(-80),
      campaign: this.campaign ? { code: this.campaign.code, place: this.campaign.place, citySize: this.campaign.citySize ?? null, theatre: this.campaign.theatre ?? 'italia' } : null,
      training: this.training ?? null,
    };
  }
}
