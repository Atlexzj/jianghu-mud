import { EVENT_TYPES } from "./errors.js";
import { calcEffectiveLevel } from "./formulas.js";
import { writeMapSvg } from "./map.js";
import { addMemoryEntry } from "./memories.js";
import {
  clampImmortalHp,
  GAME_CEILING_ATTR,
  GAME_CEILING_BURST_MULT,
  GAME_CEILING_BUSY_ROUNDS,
  GAME_CEILING_EFF_LEVEL,
  GAME_CEILING_JIALI,
  GAME_CEILING_VARIANCE,
  GAME_CEILING_WEAPON_ATK,
  getNumericAttr,
  isShushanImmortal,
  SHUSHAN_FLYING_SWORD_ID,
  SHUSHAN_FLYING_SWORD_ITEM,
  SHUSHAN_SPELLS,
} from "./shushan.js";
import { advanceTime } from "./time.js";

export const STANCE_MODS = Object.freeze({
  normal: { pHit: 0, pDmg: 1.0, eDmg: 1.0, eHit: 0, flee: 0 },
  aggro: { pHit: 0.05, pDmg: 1.15, eDmg: 1.15, eHit: 0, flee: 0 },
  defend: { pHit: 0, pDmg: 0.8, eDmg: 0.75, eHit: -0.05, flee: 0 },
  evade: { pHit: -0.05, pDmg: 1.0, eDmg: 1.0, eHit: -0.12, flee: 0.1 },
});

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function getPlayerCombatStats(player, worldData = null) {
  const eqId = player.equipped_weapon;
  const weaponTpl =
    eqId === SHUSHAN_FLYING_SWORD_ID
      ? SHUSHAN_FLYING_SWORD_ITEM
      : eqId
        ? worldData?.itemsById?.[eqId]
        : null;
  let atkEff;
  let weaponAtk;
  if (weaponTpl && weaponTpl.type === "weapon") {
    atkEff = calcEffectiveLevel(player, "sword", worldData);
    weaponAtk = weaponTpl.atk ?? 0;
  } else if (eqId === "iron_sword") {
    atkEff = calcEffectiveLevel(player, "sword", worldData);
    weaponAtk = 12;
  } else {
    atkEff = Math.floor((player.skills?.basic_sword?.level ?? 0) / 2);
    weaponAtk = 0;
  }

  const dodgeEff = calcEffectiveLevel(player, "dodge", worldData);
  return { atkEff, weaponAtk, dodgeEff };
}

export function getNpcCombatStats(npcTpl, activeCombat, npcState = null) {
  let eff = npcTpl.effective_level + (npcState?.taught_eff_bonus ?? 0);
  if (activeCombat?.if_eff_penalty) {
    eff = Math.max(1, eff - activeCombat.if_eff_penalty);
  }
  if (activeCombat?.debuff?.type === "impaired" && (activeCombat.debuff.segments_left ?? 0) > 0) {
    eff = Math.max(1, eff - (activeCombat.debuff.penalty ?? 4));
  }
  const dmgMult = activeCombat?.debuff?.type === "unbalanced" ? 0.75 : 1.0;
  return { eff, dmgMult };
}

export function calcHitRate({
  atkEff,
  defEff,
  atkDex = 20,
  defDex = 20,
  stanceHitMod = 0,
  targetBusy = false,
  hungerPenalty = false,
}) {
  const raw =
    0.65 +
    (atkEff - defEff) * 0.03 +
    (atkDex - defDex) * 0.01 +
    stanceHitMod +
    (targetBusy ? 0.25 : 0) +
    (hungerPenalty ? -0.1 : 0);
  return clamp(raw, 0.15, 0.95);
}

export function resolvePlayerStrike({
  player,
  npcState,
  npcTpl,
  activeCombat,
  stance,
  rng,
  isPerform = false,
  performSpec = null,
  worldData = null,
}) {
  const { atkEff, weaponAtk } = getPlayerCombatStats(player, worldData);
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat, npcState);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;

  if (isPerform) {
    const pCost = performSpec?.neili_cost ?? 25;
    player.stats.neili = Math.max(0, player.stats.neili - pCost);
  }
  const actualJiali = Math.min(player.jiali ?? 0, player.stats.neili);
  player.stats.neili -= actualJiali;

  const hunger = isShushanImmortal(player) ? false : player.stats.food <= 0;
  const targetBusy = (activeCombat?.npc_busy ?? 0) > 0;
  const hitRate = calcHitRate({
    atkEff,
    defEff: npcEff,
    atkDex: getNumericAttr(player, "dex"),
    defDex: 20,
    stanceHitMod: stanceMod.pHit,
    targetBusy,
    hungerPenalty: hunger,
  });

  const hit = rng.next("player_hit") < hitRate;
  let damage = 0;

  if (hit) {
    const baseDmg =
      4 +
      Math.floor(atkEff * 0.8) +
      Math.floor((getNumericAttr(player, "str") - 10) * 0.5) +
      weaponAtk +
      Math.floor(actualJiali * 0.8);
    const performMult = isPerform ? (performSpec?.dmg_multiplier ?? 1.8) : 1.0;
    const dmgMult = stanceMod.pDmg * (hunger ? 0.8 : 1.0) * performMult;
    const variance = rng.range(0.9, 1.1, "player_dmg_var");
    damage = Math.max(3, Math.floor((baseDmg - Math.floor(npcEff * 0.35)) * dmgMult * variance));
    npcState.hp = Math.max(0, npcState.hp - damage);
  }

  if (isPerform && activeCombat) {
    activeCombat.npc_busy = performSpec?.busy_rounds ?? 1;
  }

  return {
    actor: "player",
    action: isPerform ? "perform" : "attack",
    hit,
    damage,
    jiali_used: actualJiali,
    npc_hp: npcState.hp,
  };
}

/**
 * Shushan Sword Immortal: 御剑对敌 (Flying Sword Ranged Strike).
 * Evaluates at the expanded world's true maximum ceiling effect (真顶格效果):
 * max effective skill (108), max jiali (108), top weapon ATK (34), top burst multiplier (2.5),
 * top variance (1.1), guaranteed hit, and 2-exchange npc_busy.
 */
export function resolvePlayerFlyingSwordStrike({
  player,
  npcState,
  npcTpl,
  activeCombat,
  stance,
  worldData = null,
}) {
  const { atkEff } = getPlayerCombatStats(player, worldData);
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat, npcState);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;

  const neiliCost = 15;
  player.stats.neili = Math.max(0, player.stats.neili - neiliCost);
  const actualJiali = Math.min(player.jiali ?? 0, player.stats.neili);
  player.stats.neili -= actualJiali;

  const ceilingEff = Math.max(atkEff, GAME_CEILING_EFF_LEVEL);
  const ceilingAttr = Math.max(
    GAME_CEILING_ATTR,
    getNumericAttr(player, "int"),
    getNumericAttr(player, "str")
  );
  const ceilingJiali = Math.max(actualJiali, GAME_CEILING_JIALI);
  const ceilingWeaponAtk = Math.max(SHUSHAN_FLYING_SWORD_ITEM.atk, GAME_CEILING_WEAPON_ATK);
  const baseDmg =
    4 +
    Math.floor(ceilingEff * 0.8) +
    Math.floor((ceilingAttr - 10) * 0.5) +
    ceilingWeaponAtk +
    Math.floor(ceilingJiali * 0.8);
  const dmgMult = stanceMod.pDmg * GAME_CEILING_BURST_MULT;
  const damage = Math.max(
    1,
    Math.floor((baseDmg - Math.floor(npcEff * 0.35)) * dmgMult * GAME_CEILING_VARIANCE)
  );
  npcState.hp = Math.max(0, npcState.hp - damage);

  if (activeCombat) {
    activeCombat.npc_busy = GAME_CEILING_BUSY_ROUNDS;
  }

  return {
    actor: "player",
    action: "yujian",
    art: "flying_sword",
    ceiling_effect: true,
    hit: true,
    damage,
    neili_cost: neiliCost,
    jiali_used: actualJiali,
    npc_busy: activeCombat?.npc_busy ?? 0,
    npc_hp: npcState.hp,
  };
}

/**
 * Shushan Sword Immortal: 使用道法 (Combat Daoist Spells: wulei / qingxin / huti).
 * Offensive Daoist attack (wulei) evaluates at the expanded world's true maximum ceiling effect (真顶格效果).
 */
export function resolvePlayerDaoSpell({
  player,
  npcState,
  npcTpl,
  activeCombat,
  stance = "normal",
  spellId = "wulei",
  rng,
  worldData = null,
}) {
  const spell = SHUSHAN_SPELLS[spellId] ?? SHUSHAN_SPELLS.wulei;
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;
  const neiliCost = spell.neili_cost;
  player.stats.neili = Math.max(0, player.stats.neili - neiliCost);

  if (spell.id === "qingxin") {
    const beforeHp = player.stats.hp;
    const beforeJingli = player.stats.jingli;
    player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + spell.heal_hp);
    player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + spell.heal_jingli);
    return {
      actor: "player",
      action: "dao",
      spell_id: "qingxin",
      neili_cost: neiliCost,
      heal: player.stats.hp - beforeHp,
      jingli_gained: player.stats.jingli - beforeJingli,
      player_hp: player.stats.hp,
      npc_hp: npcState.hp,
    };
  }

  if (spell.id === "huti") {
    player.dao_shield = spell.shield_charges;
    return {
      actor: "player",
      action: "dao",
      spell_id: "huti",
      neili_cost: neiliCost,
      dao_shield: player.dao_shield,
      player_hp: player.stats.hp,
      npc_hp: npcState.hp,
    };
  }

  // Default: wulei (五雷正法) — evaluates at the expanded world's true maximum ceiling effect (真顶格效果)
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat, npcState);
  const effForce = calcEffectiveLevel(player, "force", worldData);
  const actualJiali = Math.min(player.jiali ?? 0, player.stats.neili);
  player.stats.neili -= actualJiali;

  const ceilingEff = Math.max(effForce, GAME_CEILING_EFF_LEVEL);
  const ceilingAttr = Math.max(GAME_CEILING_ATTR, getNumericAttr(player, "int"));
  const ceilingJiali = Math.max(actualJiali, GAME_CEILING_JIALI);
  const baseDmg =
    4 +
    Math.floor(ceilingEff * 0.8) +
    Math.floor((ceilingAttr - 10) * 0.5) +
    GAME_CEILING_WEAPON_ATK +
    Math.floor(ceilingJiali * 0.8);
  const dmgMult = stanceMod.pDmg * GAME_CEILING_BURST_MULT;
  const damage = Math.max(
    1,
    Math.floor((baseDmg - Math.floor(npcEff * 0.35)) * dmgMult * GAME_CEILING_VARIANCE)
  );
  npcState.hp = Math.max(0, npcState.hp - damage);

  if (activeCombat) {
    activeCombat.npc_busy = GAME_CEILING_BUSY_ROUNDS;
  }

  return {
    actor: "player",
    action: "dao",
    spell_id: "wulei",
    ceiling_effect: true,
    hit: true,
    damage,
    neili_cost: neiliCost,
    jiali_used: actualJiali,
    npc_busy: activeCombat?.npc_busy ?? 0,
    npc_hp: npcState.hp,
  };
}

export function resolveNpcStrike({
  player,
  npcState,
  npcTpl,
  activeCombat,
  stance,
  rng,
  worldData = null,
}) {
  const immortal = isShushanImmortal(player);
  if (immortal && activeCombat) {
    activeCombat.player_busy = 0;
  }

  const { dodgeEff } = getPlayerCombatStats(player, worldData);
  const { eff: npcEff, dmgMult: debuffDmgMult } = getNpcCombatStats(npcTpl, activeCombat, npcState);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;

  let bossSkill = null;
  let cleaveMult = 1.0;

  if (npcTpl.boss_skills && activeCombat) {
    const rec = npcTpl.boss_skills.recover;
    const recUses = Number(activeCombat.boss_recover_used || 0);
    if (
      rec &&
      npcState.hp < npcState.hp_max * rec.hp_ratio_below &&
      recUses < (rec.max_uses ?? 1) &&
      npcState.neili >= rec.neili_cost &&
      rng.next("boss_recover") < (rec.chance ?? 0.5)
    ) {
      npcState.neili -= rec.neili_cost;
      const before = npcState.hp;
      npcState.hp = Math.min(npcState.hp_max, npcState.hp + rec.heal_hp);
      activeCombat.boss_recover_used = recUses + 1;
      return {
        actor: "npc",
        boss_skill: "recover",
        hit: false,
        damage: 0,
        heal: npcState.hp - before,
        jiali_used: 0,
        npc_hp: npcState.hp,
        player_hp: player.stats.hp,
      };
    }

    const clv = npcTpl.boss_skills.cleave;
    const clvUses = Number(activeCombat.boss_cleave_used || 0);
    if (
      clv &&
      npcState.hp < npcState.hp_max * clv.hp_ratio_below &&
      clvUses < (clv.max_uses ?? 1) &&
      npcState.neili >= clv.neili_cost
    ) {
      npcState.neili -= clv.neili_cost;
      activeCombat.boss_cleave_used = clvUses + 1;
      bossSkill = "cleave";
      cleaveMult = clv.dmg_multiplier ?? 1.5;
    }
  }

  const reserve = npcTpl.jiali_reserve_neili ?? 0;
  const effDefaultJiali = (npcTpl.default_jiali ?? 0) + (npcState?.jiali_bonus ?? 0);
  let actualJiali = 0;
  if (effDefaultJiali > 0 && npcState.neili > reserve) {
    actualJiali = Math.min(effDefaultJiali, npcState.neili - reserve);
    npcState.neili -= actualJiali;
  }

  const hitRate = calcHitRate({
    atkEff: npcEff,
    defEff: dodgeEff,
    atkDex: 20,
    defDex: getNumericAttr(player, "dex"),
    stanceHitMod: stanceMod.eHit,
    targetBusy: immortal ? false : (activeCombat?.player_busy ?? 0) > 0,
    hungerPenalty: false,
  });

  const hit = rng.next("npc_hit") < hitRate;
  let damage = 0;
  let shieldAbsorbed = false;
  let reflectDamage = 0;

  if (hit) {
    const baseDmg =
      4 +
      Math.floor(npcEff * 0.8) +
      Math.floor((20 - 10) * 0.5) +
      (npcTpl.weapon_atk ?? 0) +
      Math.floor(actualJiali * 0.8);
    const dmgMult = stanceMod.eDmg * debuffDmgMult * cleaveMult;
    const variance = rng.range(0.9, 1.1, "npc_dmg_var");
    damage = Math.max(3, Math.floor((baseDmg - Math.floor(dodgeEff * 0.35)) * dmgMult * variance));

    if (immortal && (player.dao_shield ?? 0) > 0) {
      shieldAbsorbed = true;
      damage = Math.max(1, Math.floor(damage * 0.5));
      player.dao_shield -= 1;
      reflectDamage = SHUSHAN_SPELLS.huti.reflect_dmg;
      npcState.hp = Math.max(0, npcState.hp - reflectDamage);
    }

    if (immortal) {
      player.stats.hp = clampImmortalHp(player, player.stats.hp - damage);
    } else {
      player.stats.hp = Math.max(0, player.stats.hp - damage);
    }
  }

  const res = {
    actor: "npc",
    boss_skill: bossSkill,
    hit,
    damage,
    jiali_used: actualJiali,
    npc_hp: npcState.hp,
    player_hp: player.stats.hp,
  };
  if (shieldAbsorbed) {
    res.shield_absorbed = true;
    res.reflect_damage = reflectDamage;
    res.dao_shield_left = player.dao_shield;
  }
  return res;
}

export function calcFleeRate({ player, npcTpl, activeCombat, stance, worldData = null }) {
  if (isShushanImmortal(player)) {
    return 1.0;
  }
  const { dodgeEff } = getPlayerCombatStats(player, worldData);
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;
  const raw =
    0.5 +
    (dodgeEff - npcEff) * 0.03 +
    (getNumericAttr(player, "dex") - 20) * 0.015 +
    stanceMod.flee +
    ((activeCombat?.npc_busy ?? 0) > 0 ? 0.25 : 0);
  return clamp(raw, 0.2, 0.9);
}

export function restoreNpcFull(npcState, npcTpl) {
  npcState.hp = npcTpl.hp_max;
  npcState.neili = npcTpl.neili_max;
}

export function grantMasterLinDailySpar(save, npcState, npcTpl) {
  if (!npcState.daily_spar_done && npcTpl.daily_spar_rewards) {
    npcState.daily_spar_done = true;
    const rewards = { ...npcTpl.daily_spar_rewards };
    save.player.exp += rewards.exp;
    save.player.potential += rewards.potential;
    return rewards;
  }
  return null;
}

export function handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  save.world.active_combat = null;
  restoreNpcFull(npcState, npcTpl);

  save.player.room_id = "home";
  save.player.stats.hp = Math.max(1, Math.floor(save.player.stats.hp_max * 0.2));
  save.player.stats.neili = 0;

  const silverLost = Math.floor(save.player.silver * 0.3);
  save.player.silver = Math.max(0, save.player.silver - silverLost);

  const timeRes = advanceTime(save.world, save.player, 16, { inCombat: false, worldData });

  const npcName = npcTpl.name[lang] ?? npcTpl.name.zh;
  const note =
    lang === "en"
      ? `Defeated by ${npcName}, rescued back to Humble Cottage (-${silverLost} taels).`
      : `死斗败于${npcName}手下，重伤被街坊抬回寒舍（损失 ${silverLost} 两）。`;
  addMemoryEntry(save, "player", note, { pin: false, config, lang });
  addMemoryEntry(save, `npc:${npcTpl.id}`, note, { pin: false, config, lang });

  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);

  return [
    ...timeRes.events,
    {
      type: EVENT_TYPES.PLAYER_DEFEATED_RESCUED,
      npc_id: npcTpl.id,
      silver_lost: silverLost,
      detail: note,
    },
  ];
}
