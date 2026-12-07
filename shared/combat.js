// ============================================================================
//  MOTORE DI COMBATTIMENTO — soldato per soldato
// ----------------------------------------------------------------------------
//  Ogni uomo vivo di un plotone sceglie un bersaglio, tira 1d20 + modificatori
//  contro la CA del bersaglio (con bonus/malus) e, se colpisce, tira il dado di
//  danno della sua truppa (con bonus/malus). Il danno si sottrae ai PV di QUEL
//  soldato: a 0 PV cade, sotto il massimo è ferito.
//
//  Interpretazione di bonus/malus (valori PROVVISORI, in COMBAT_CONFIG):
//   - "bonus vs X": attaccando un X il soldato ha +2 al colpire e +1 al danno
//   - "malus vs X": attaccando un X il soldato ha −2 al colpire e −1 al danno
//   - un colpo andato a segno infligge sempre almeno 1 danno
//   - 20 naturale colpisce sempre, 1 naturale manca sempre
//   - se una truppa ha bonus E malus contro lo stesso tipo vale activeEdge()
//  Altri modificatori: aura del comandante, collina, eroi, carte speciali.
//
//  Usato da:
//   - resolveAttack(): attacco di un singolo plotone (+ risposta in mischia)
//   - shared/battle.js: battaglia campale fra eserciti schierati in linea
// ============================================================================
import { typeInfo, typeName, unitInfo } from './troops.js';
import { terrainInfo } from './terrain.js';

export const COMBAT_CONFIG = {
  bonusHit: 2, bonusDamage: 1,   // PROVVISORIO
  malusHit: -2, malusDamage: -1, // PROVVISORIO
  meleeRetaliation: true,
};

export function rollDice(expr, rand = Math.random) {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(expr.replace(/\s/g, ''));
  if (!m) throw new Error(`Dado non valido: ${expr}`);
  let tot = 0;
  for (let i = 0; i < +m[1]; i++) tot += 1 + Math.floor(rand() * +m[2]);
  return Math.max(0, tot + (m[3] ? +m[3] : 0));
}

export const aliveMen = u => u.men.filter(h => h > 0).length;
export const livingIdx = u => u.men.flatMap((h, i) => (h > 0 ? [i] : []));

// Comandante in seconda linea: si può colpire solo quando è caduta almeno
// metà dei plotoni del suo schieramento (comandante escluso).
export function commanderProtected(u, units) {
  if (u.type !== 'comandante') return false;
  const own = units.filter(x => x.side === u.side && x.type !== 'comandante');
  if (!own.length) return false;
  return own.filter(x => aliveMen(x) === 0).length < own.length / 2;
}

// Bonus o malus che valgono in questo momento.
// Se una truppa ha bonus E malus contro lo stesso tipo (cavalleria/arcieri):
//  - i tiratori (gittata > 1) usano il bonus a distanza (1° scontro o tiro) e il malus in mischia;
//  - le truppe da mischia subiscono il malus a distanza e usano il bonus in mischia (la carica).
export function activeEdge(att, def, ctx = {}) {
  const A = typeInfo(att.type);
  const b = A.bonusVs.includes(def.type), m = A.malusVs.includes(def.type);
  if (!(b && m)) return { bonus: b, malus: m };
  const atRange = !!ctx.ranged || ctx.clash === 1;
  const shooter = A.range > 1;
  const useBonus = shooter ? atRange : !atRange;
  return { bonus: useBonus, malus: !useBonus, phase: atRange ? 'a distanza' : 'in mischia' };
}

// Modificatori al colpire e al danno di un soldato di `att` contro `def`.
export function attackModifiers(att, def, ctx = {}) {
  const edge = activeEdge(att, def, ctx);
  const hit = [], dmg = [];
  const tag = edge.phase ? ` (${edge.phase})` : '';
  if (edge.bonus) {
    hit.push({ label: `bonus vs ${typeName(def.type)}${tag}`, value: COMBAT_CONFIG.bonusHit });
    dmg.push({ label: `bonus vs ${typeName(def.type)}${tag}`, value: COMBAT_CONFIG.bonusDamage });
  }
  if (ctx.initiative) hit.push({ label: 'iniziativa', value: ctx.initiative });
  if (edge.malus) {
    hit.push({ label: `malus vs ${typeName(def.type)}${tag}`, value: COMBAT_CONFIG.malusHit });
    dmg.push({ label: `malus vs ${typeName(def.type)}${tag}`, value: COMBAT_CONFIG.malusDamage });
  }
  if (ctx.aura) hit.push({ label: 'aura comandante', value: ctx.aura });
  for (const m of ctx.hooks?.attackMods?.(att, ctx) ?? []) hit.push(m);
  const ta = terrainInfo(ctx.attackerTerrain);
  if (ta.attackBonus) hit.push({ label: ta.name, value: ta.attackBonus });
  if (att.effects?.attackBonus) hit.push({ label: 'carta', value: att.effects.attackBonus });
  for (const m of ctx.formationHit ?? []) hit.push(m);
  return { hit, dmg };
}

export function defenseParts(def, ctx = {}) {
  const D = unitInfo(def);
  const parts = [{ label: 'CA', value: D.armorClass }];
  for (const m of ctx.hooks?.defenseMods?.(def, ctx) ?? []) parts.push(m);
  const td = terrainInfo(ctx.defenderTerrain);
  if (td.defense) parts.push({ label: td.name, value: td.defense });
  if (def.effects?.acBonus) parts.push({ label: 'carta', value: def.effects.acBonus });
  for (const m of ctx.formationAC ?? []) parts.push(m);
  return parts;
}

const sum = a => a.reduce((s, m) => s + m.value, 0);

// Un singolo colpo: il soldato di `att` attacca il soldato `man` di `def`.
// apply=false: il danno non viene applicato subito (scontri simultanei).
export function strike(att, def, man, ctx, rand = Math.random, apply = true) {
  const mods = attackModifiers(att, def, ctx);
  const hitMod = sum(mods.hit), dmgMod = sum(mods.dmg);
  const ac = sum(defenseParts(def, ctx));
  const d20 = 1 + Math.floor(rand() * 20);
  const total = d20 + hitMod;
  const hit = d20 === 20 || (d20 !== 1 && total >= ac);
  let dmg = 0, kill = false;
  if (hit) {
    dmg = Math.max(1, rollDice(unitInfo(att).damage, rand) + dmgMod);
    if (apply) {
      const before = def.men[man];
      def.men[man] = Math.max(0, before - dmg);
      kill = before > 0 && def.men[man] === 0;
    }
  }
  return { a: att.id, t: def.id, man, d20, mod: hitMod, total, ac, hit, dmg, dmgMod, kill };
}

// Tutti gli uomini vivi di `att` colpiscono soldati casuali di `def`.
function volley(att, def, ctx, rand) {
  const mods = attackModifiers(att, def, ctx);
  const defParts = defenseParts(def, ctx);
  const rolls = [];
  const shooters = aliveMen(att);
  for (let i = 0; i < shooters; i++) {
    const living = livingIdx(def);
    if (!living.length) break;
    rolls.push(strike(att, def, living[Math.floor(rand() * living.length)], ctx, rand));
  }
  const hits = rolls.filter(r => r.hit).length, killed = rolls.filter(r => r.kill).length;
  return {
    attacker: att.id, defender: def.id, mods: mods.hit, dmgMods: mods.dmg, modTot: sum(mods.hit),
    defParts, target: sum(defParts), rolls, hits, killed,
  };
}

// ctx: { ranged, attackerTerrain, defenderTerrain, aura, defenderAura,
//        hooks: { attackMods(unit, ctx), defenseMods(unit, ctx) } }  (eroi, ecc.)
function defaultResolver(att, def, ctx, rand = Math.random) {
  const result = { ranged: !!ctx.ranged, volleys: [] };
  result.volleys.push(volley(att, def, ctx, rand));
  if (!ctx.ranged && COMBAT_CONFIG.meleeRetaliation && aliveMen(def) > 0) {
    result.volleys.push(volley(def, att, {
      attackerTerrain: ctx.defenderTerrain, defenderTerrain: ctx.attackerTerrain,
      aura: ctx.defenderAura, hooks: ctx.hooks,
    }, rand));
  }
  return result;
}

let resolver = defaultResolver;
export function setCombatResolver(fn) { resolver = fn; }
export function resolveAttack(att, def, ctx, rand) { return resolver(att, def, ctx, rand); }
