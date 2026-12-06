// ============================================================================
//  MOTORE DI COMBATTIMENTO — SEGNAPOSTO PROVVISORIO
// ----------------------------------------------------------------------------
//  Le vere meccaniche verranno definite in seguito. Tutta la logica di
//  combattimento passa da resolveAttack(): per cambiarla basta sostituire
//  questo file (o registrare un altro resolver con setCombatResolver).
//
//  Regola provvisoria:
//   - ogni uomo vivo del plotone attaccante tira 1d20 + modificatori
//   - colpisce se il totale >= CA del difensore (+ bonus terreno/effetti)
//     (20 naturale colpisce sempre, 1 naturale manca sempre)
//   - ogni colpo infligge il dado di danno al primo uomo vivo del difensore;
//     a 0 PV l'uomo cade (il danno in eccesso va perso)
//   - modificatori: +2 se il difensore è fra i "bonus" dell'attaccante,
//     +2 se l'attaccante è fra i "malus contro" del difensore (vulnerabilità),
//     +1 aura del comandante adiacente, +1 da collina, effetti delle carte
//   - in mischia i superstiti del difensore rispondono una volta (risposta)
//   - eroi: ctx.hooks aggiunge i modificatori dei capitani di ventura
// ============================================================================
import { typeInfo, typeName, unitInfo } from './troops.js';
import { terrainInfo } from './terrain.js';

export const COMBAT_CONFIG = {
  bonusModifier: 2,
  vulnerabilityModifier: 2,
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

function attackModifiers(att, def, ctx) {
  const A = typeInfo(att.type), D = typeInfo(def.type);
  const mods = [];
  if (A.bonusVs.includes(def.type)) mods.push({ label: `bonus vs ${typeName(def.type)}`, value: COMBAT_CONFIG.bonusModifier });
  if (D.malusVs.includes(att.type)) mods.push({ label: `${typeName(def.type)} vulnerabile`, value: COMBAT_CONFIG.vulnerabilityModifier });
  if (ctx.aura) mods.push({ label: 'aura comandante', value: ctx.aura });
  for (const m of ctx.hooks?.attackMods?.(att, ctx) ?? []) mods.push(m);
  const ta = terrainInfo(ctx.attackerTerrain);
  if (ta.attackBonus) mods.push({ label: ta.name, value: ta.attackBonus });
  if (att.effects?.attackBonus) mods.push({ label: 'carta', value: att.effects.attackBonus });
  return mods;
}

function defenseValue(def, ctx) {
  const D = unitInfo(def);
  const parts = [{ label: 'CA', value: D.armorClass }];
  for (const m of ctx.hooks?.defenseMods?.(def, ctx) ?? []) parts.push(m);
  const td = terrainInfo(ctx.defenderTerrain);
  if (td.defense) parts.push({ label: td.name, value: td.defense });
  if (def.effects?.acBonus) parts.push({ label: 'carta', value: def.effects.acBonus });
  return parts;
}

function volley(att, def, ctx, rand) {
  const mods = attackModifiers(att, def, ctx);
  const modTot = mods.reduce((s, m) => s + m.value, 0);
  const defParts = defenseValue(def, ctx);
  const target = defParts.reduce((s, p) => s + p.value, 0);
  const dmgExpr = unitInfo(att).damage;
  const rolls = [];
  let hits = 0, killed = 0;
  const shooters = aliveMen(att);
  for (let i = 0; i < shooters; i++) {
    const d20 = 1 + Math.floor(rand() * 20);
    const total = d20 + modTot;
    const hit = d20 === 20 || (d20 !== 1 && total >= target);
    let dmg = 0;
    if (hit) {
      hits++;
      dmg = rollDice(dmgExpr, rand);
      const j = def.men.findIndex(h => h > 0);
      if (j >= 0) { def.men[j] = Math.max(0, def.men[j] - dmg); if (def.men[j] === 0) killed++; }
    }
    rolls.push({ d20, total, hit, dmg });
  }
  return { attacker: att.id, defender: def.id, mods, modTot, defParts, target, rolls, hits, killed };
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
