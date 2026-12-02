import {
  calcFleeRate,
  grantMasterLinDailySpar,
  handlePlayerDefeatedRescued,
  resolveNpcStrike,
  resolvePlayerDaoSpell,
  resolvePlayerFlyingSwordStrike,
  resolvePlayerStrike,
  restoreNpcFull,
  STANCE_MODS,
} from "../combat.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { calcEffectiveLevel } from "../formulas.js";
import { addInvItem, hasInvItem } from "../inventory.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { isShushanImmortal, revealImmortalToRoomNpcs, SHUSHAN_SPELLS } from "../shushan.js";
import { isNpcVisible } from "../secrets.js";
import { onBoardCombatVictory } from "../boards.js";
import { persistSave } from "../storage.js";
import { advanceStoryNode, ensureStoryDb, finalizeWorldEnding, triggerKuihuaFounderEmergence } from "../story_db.js";
import { advanceTime, KE_PER_SHICHEN } from "../time.js";

const VALID_ACTIONS = new Set(["attack", "perform", "exert", "yujian", "flying_sword", "dao", "spell", "flee"]);
const VALID_MODES = new Set(["spar", "kill"]);
const COMBAT_DAO_SPELLS = new Set(["wulei", "qingxin", "huti"]);

function handleVictory({ save, npcState, npcTpl, combat, worldData, config, rng, lang }) {
  const events = [];
  save.world.active_combat = null;

  if (combat.mode === "spar") {
    restoreNpcFull(npcState, npcTpl);
    const rewards = grantMasterLinDailySpar(save, npcState, npcTpl);
    events.push({
      type: EVENT_TYPES.COMBAT_SPAR_END,
      winner: "player",
      npc_id: npcTpl.id,
      rewards,
      detail: rewards
        ? `${npcTpl.name[lang] ?? npcTpl.name.zh} nodded in approval (+${rewards.exp} exp, +${rewards.potential} potential).`
        : `${npcTpl.name[lang] ?? npcTpl.name.zh} stepped back and cupped hands in concession.`,
    });
    return { ended: true, outcome: "spar_win", rewards, events };
  }

  // kill mode victory
  npcState.alive = false;
  if (npcTpl.respawn_shichen !== null && npcTpl.respawn_shichen !== undefined) {
    npcState.respawn_at_ke = save.world.time.total_ke + npcTpl.respawn_shichen * KE_PER_SHICHEN;
  }

  const rewards = npcTpl.rewards ? { ...npcTpl.rewards } : { exp: 0, potential: 0, silver: 0 };
  save.player.exp += rewards.exp;
  save.player.potential += rewards.potential;
  save.player.silver += rewards.silver;

  if (npcTpl.id === "thug") {
    events.push({
      type: EVENT_TYPES.NPC_BEG_MERCY,
      npc_id: npcTpl.id,
      rewards,
      detail: "The Street Ruffian threw down his fists, begged for mercy, and fled.",
    });
  } else if (npcTpl.id === "bandit_boss") {
    save.world.flags.boss_defeated = true;
    const daysElapsed = Math.floor(save.world.time.total_ke / 96) + 1;
    const method = combat.debuff ? "tactical" : "direct";
    const effSword = calcEffectiveLevel(save.player, "sword", worldData);
    const note =
      lang === "en"
        ? `Slew the Ruined Temple killer (${method}) on Day ${daysElapsed}; Qingshui Town roads to the wider Jianghu are now open.`
        : `除灭清水镇破庙杀人魔（${method === "tactical" ? "智取" : "硬刚"}），出镇官道解封，正式踏入《笑傲江湖》大江湖。`;
    addMemoryEntry(save, "player", note, { pin: true, config, lang });
    events.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      npc_id: npcTpl.id,
      stage: "qingshui_cleared",
      days_elapsed: daysElapsed,
      method,
      effective_sword_level: effSword,
      rewards,
      detail: note,
    });
  } else if (npcTpl.id === "mu_gaofeng") {
    save.world.flags.lin_pingzhi_rescued = true;
    save.world.flags.xiangyang_lane_unlocked = true;
    if (save.world.npcs?.lin_pingzhi) {
      save.world.npcs.lin_pingzhi.affinity = (save.world.npcs.lin_pingzhi.affinity ?? 0) + 25;
    }
    const note = lang === "en"
      ? "Defeated Frontier Hunchback Mu Gaofeng and rescued Lin Pingzhi, who gratefully reveals the secret of the Xiangyang Lane Old House."
      : "击退塞外头陀木高峰救下林平之，林平之感激涕零，悄声道出福州向阳巷老宅之秘！";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
  } else if (npcTpl.id === "tian_boguang") {
    save.world.flags.huiyan_yilin_saved = true;
    for (const [nid, delta] of [["yilin", 25], ["dingxian", 15], ["linghu_chong", 15]]) {
      if (save.world.npcs?.[nid]) {
        save.world.npcs[nid].affinity = (save.world.npcs[nid].affinity ?? 0) + delta;
      }
    }
    const note = lang === "en"
      ? "Defeated Tian Boguang at Huiyan Pavilion and protected Hengshan nun Yilin, earning praise across Hengyang."
      : "于衡阳回雁楼力挫万里独行田伯光、护下恒山小师太仪琳，一时传为江湖佳话！";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
  } else if (npcTpl.id === "yu_canghai") {
    save.world.flags.fuwei_saved = true;
    const atFuzhou = save.player.room_id === "fuzhou";
    const note = lang === "en"
      ? atFuzhou
        ? "Slew Yu Canghai in Fuzhou, saving Fuwei Escort Agency from annihilation (IF branch)."
        : "Preemptively slew Yu Canghai before his raid, sparing Fuwei Escort Agency from annihilation (IF branch)."
      : atFuzhou
        ? "于福州截杀青城派余沧海，力保福威镖局免遭灭门之劫！"
        : "抢在青城派南下生变前击杀余沧海，从源头保住福州福威镖局免遭灭门之劫！";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
    addMemoryEntry(save, "room:fuzhou", note, { pin: false, config, lang });
    if (ensureStoryDb(save).nodes.fuwei_crisis?.status !== "resolved") {
      advanceStoryNode(
        save,
        { nodeId: "fuwei_crisis", status: "resolved", outcome: "fuwei_saved", summary: note, tags: ["combat"] },
        lang
      );
    }
  } else if (npcTpl.id === "fei_bin") {
    save.world.flags.liu_qu_saved = true;
    if (!hasInvItem(save.player, "xiaoao_score")) {
      addInvItem(save.player, "xiaoao_score", 1, { undroppable: true });
    }
    const atLiuManor = save.player.room_id === "liu_manor";
    const note = lang === "en"
      ? atLiuManor
        ? "Defeated Songshan's Fei Bin at Liu Manor, saving Liu Zhengfeng and Qu Yang (IF branch)."
        : "Preemptively defeated Songshan's Fei Bin before the Golden Basin ambush, sparing Liu Zhengfeng and Qu Yang (IF branch)."
      : atLiuManor
        ? "于衡阳刘府击杀大嵩阳手费彬，保下刘正风与曲洋并获赠《笑傲江湖》曲谱！"
        : "抢在金盆洗手生变前击杀大嵩阳手费彬，预先保下刘正风与曲洋并获《笑傲江湖》曲谱！";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
    addMemoryEntry(save, "room:liu_manor", note, { pin: false, config, lang });
    if (ensureStoryDb(save).nodes.golden_basin?.status !== "resolved") {
      advanceStoryNode(
        save,
        { nodeId: "golden_basin", status: "resolved", outcome: "liu_qu_saved", summary: note, tags: ["combat"] },
        lang
      );
    }
  } else if (npcTpl.id === "yue_buqun") {
    save.world.flags.yue_exposed = true;
    const note = lang === "en"
      ? "Exposed and defeated 'Gentleman Sword' Yue Buqun atop Mount Hua."
      : "于华山揭破并击败伪君子岳不群，震动五岳剑派。";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
  } else if (npcTpl.id === "huangzhonggong") {
    save.world.flags.meizhuang_cleared = true;
    const note = lang === "en"
      ? "Defeated Huangzhonggong at West Lake Plum Manor, opening the dungeon secret."
      : "于西湖梅庄击败黄钟公，打通水牢密道。";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
  } else if (npcTpl.id === "zuo_lengchan") {
    save.world.flags.songshan_cleared = true;
    if (save.world.flags.shaolin_siege_started && !save.world.flags.shaolin_three_duels) {
      save.world.flags.shaolin_three_duels = true;
    }
    const note = lang === "en"
      ? "Defeated Zuo Lengchan at Mount Song Fengchan Platform, thwarting his Five Mountains merger."
      : "于嵩山封禅台击败左冷禅，粉碎五岳并派图谋。";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
  } else if (npcTpl.id === "dongfang_bubai") {
    triggerKuihuaFounderEmergence(save, { outcome: "dongfang_defeated", lang });
    if (!hasInvItem(save.player, "palace_token")) {
      addInvItem(save.player, "palace_token", 1, { undroppable: true });
    }
    for (const sid of ["kuihua_force", "kuihua_needle", "kuihua_dodge"]) {
      if (!save.player.skills[sid]) save.player.skills[sid] = { level: 1, progress: 0 };
    }
    const note = lang === "en"
      ? "Defeated Dongfang Bubai at Black Wood Cliff and uncovered the Imperial Inner Sanctum Token pointing to Huang Shang."
      : "黑木崖击败东方不败，夺得紫禁大内密令，惊悉幕后黑手乃深宫大太监黄裳！";
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
    addMemoryEntry(save, "room:heimuya", note, { pin: false, config, lang });
  } else if (npcTpl.id === "huang_shang") {
    save.world.flags.huang_shang_defeated = true;
    advanceStoryNode(save, { nodeId: "palace_finale", status: "resolved", outcome: "huang_shang_defeated" }, lang);
    if (!save.player.skills.jiuyin_kuihua) save.player.skills.jiuyin_kuihua = { level: 1, progress: 0 };
    finalizeWorldEnding(save, { endingId: "player_finale_victory", lang });
    const daysElapsed = Math.floor(save.world.time.total_ke / 96) + 1;
    const note = lang === "en"
      ? `Defeated centuries-old demi-immortal Grand Eunuch Huang Shang inside the Imperial Palace on Day ${daysElapsed}, ending the Sunflower Manual conspiracy!`
      : `于皇城深宫击败数百年人间半仙黄裳（历经 ${daysElapsed} 日），终结《葵花宝典》百年江湖棋局！`;
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
    events.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      npc_id: npcTpl.id,
      finale: true,
      stage: "xiaoao_finale_cleared",
      days_elapsed: daysElapsed,
      rewards,
      detail: note,
    });
  } else if (npcTpl.is_dynamic_board_npc) {
    const boardVic = onBoardCombatVictory(save, npcTpl, worldData, rng, lang);
    events.push(...boardVic.events);
  }

  return { ended: true, outcome: "kill_win", rewards, events };
}

function isNpcDefeated(mode, npcTpl, npcState) {
  return (
    (mode === "kill" && npcTpl.id === "thug" && npcState.hp <= Math.floor(npcState.hp_max * 0.1)) ||
    (mode === "kill" && npcState.hp <= 0) ||
    (mode === "spar" && npcState.hp <= Math.floor(npcState.hp_max * 0.1))
  );
}

export function handleFight({ args, flags, save, worldData, config, rng, activeSlot }) {
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const immortal = isShushanImmortal(player);
  const existingCombat = save.world.active_combat;

  const npcId = args[0] ?? existingCombat?.npc_id;
  if (!npcId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing npc_id for 'fight'.",
      "Use: fight <npc_id> [--mode <spar|kill>] [--stance <aggro|defend|evade>] [--action <attack|perform|exert|yujian|dao|flee>]"
    );
  }

  const npcState = save.world.npcs?.[npcId];
  const npcTpl = worldData.npcsById[npcId];
  if (!npcState || !npcTpl || !npcState.alive || npcState.room_id !== player.room_id || !isNpcVisible(npcTpl, save)) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `NPC '${npcId}' is not present here.`,
      "Run: look"
    );
  }

  if (npcId === "ren_woxing" && !save.world.flags?.meizhuang_cleared) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "Ren Woxing is locked deep inside West Lake Plum Manor's submerged dungeon.",
      "Defeat Huangzhonggong at Plum Manor (meizhuang) first to open the dungeon passage."
    );
  }
  if (!npcTpl.allowed_modes || npcTpl.allowed_modes.length === 0) {
    throw new SoftError(
      ERROR_CODES.NON_COMBAT_NPC,
      `${npcTpl.name[lang] ?? npcTpl.name.zh} is not a combatant.`,
      "You cannot fight peaceful townsfolk."
    );
  }

  let mode = flags.mode;
  if (existingCombat) {
    if (existingCombat.npc_id !== npcId) {
      throw new SoftError(
        ERROR_CODES.IN_COMBAT,
        `You are already in combat with '${existingCombat.npc_id}'.`,
        `Continue fighting '${existingCombat.npc_id}' or flee first.`
      );
    }
    if (mode && mode !== existingCombat.mode) {
      throw new SoftError(
        ERROR_CODES.COMBAT_MODE_FORBIDDEN,
        `Cannot switch combat mode from '${existingCombat.mode}' to '${mode}' mid-fight.`,
        "Omit --mode to continue the current fight."
      );
    }
    mode = existingCombat.mode;
  } else {
    if (!mode) {
      mode = npcTpl.allowed_modes[0];
    }
    if (!VALID_MODES.has(mode) || !npcTpl.allowed_modes.includes(mode)) {
      throw new SoftError(
        ERROR_CODES.COMBAT_MODE_FORBIDDEN,
        `Mode '${mode}' is forbidden against '${npcId}'.`,
        `Allowed modes: ${npcTpl.allowed_modes.join(", ")}`
      );
    }
  }

  const stance = flags.stance ?? "normal";
  if (!STANCE_MODS[stance]) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid stance '${stance}'.`,
      "Use: aggro, defend, or evade."
    );
  }

  const rawAction = flags.action ?? "attack";
  if (!VALID_ACTIONS.has(rawAction)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid action '${rawAction}'.`,
      immortal
        ? "Use: attack, perform, exert, yujian, dao, or flee."
        : "Use: attack, perform, exert, or flee."
    );
  }
  const action =
    rawAction === "flying_sword" ? "yujian" : rawAction === "spell" ? "dao" : rawAction;
  const spellId = action === "dao" ? (flags.spell ?? "wulei") : null;

  // Action pre-checks before mutating combat state
  let activePerformSpec = null;
  if (action === "perform") {
    const enabledSwordId = player.enabled?.sword;
    const swordTpl = enabledSwordId ? worldData.skillsById[enabledSwordId] : null;
    const pSpec = swordTpl?.perform ?? null;
    const swordLvl = enabledSwordId ? (player.skills?.[enabledSwordId]?.level ?? 0) : 0;
    const eqTpl =
      player.equipped_weapon === "shushan_flying_sword"
        ? { type: "weapon" }
        : player.equipped_weapon
          ? worldData.itemsById[player.equipped_weapon]
          : null;
    const hasSwordWeapon = Boolean(eqTpl && eqTpl.type === "weapon");
    if (!pSpec || !hasSwordWeapon || swordLvl < pSpec.unlock_level) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        "perform requires a sword equipped and an enabled sword skill at its unlock level (e.g. qingyun_sword/huashan_sword >= 15, dugu_nine_swords >= 10).",
        "Equip a sword, enable a special sword skill, and train it to its perform unlock level."
      );
    }
    if (player.stats.neili < pSpec.neili_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `perform requires ${pSpec.neili_cost} Neili (you have ${player.stats.neili}).`,
        "Use attack, exert, or flee."
      );
    }
    activePerformSpec = pSpec;
  } else if (action === "exert") {
    const enabledForce = player.enabled?.force ? worldData.skillsById[player.enabled.force] : null;
    if (!enabledForce || enabledForce.unlocks_exert !== "recover") {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        "exert requires a special Neigong enabled (e.g. tuna_force, zixia_force, yijin_force, or xixing_force).",
        "Use attack or flee."
      );
    }
    if (player.stats.neili < 15) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `exert requires 15 Neili (you have ${player.stats.neili}).`,
        "Use attack or flee."
      );
    }
  } else if (action === "yujian") {
    if (!immortal) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        "Flying Sword Combat (yujian / 御剑对敌) can only be used by a Shushan Sword Immortal.",
        "Use: attack, perform, exert, or flee."
      );
    }
    if (player.stats.neili < 15) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Flying Sword Combat (yujian) requires 15 Neili (you have ${player.stats.neili}).`,
        "Use attack or flee."
      );
    }
  } else if (action === "dao") {
    if (!immortal) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        "Daoist spells (dao / 道法) can only be cast by a Shushan Sword Immortal.",
        "Use: attack, perform, exert, or flee."
      );
    }
    if (!COMBAT_DAO_SPELLS.has(spellId)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid combat Daoist spell '${spellId}'.`,
        "Use: --spell wulei (五雷正法), --spell qingxin (太清回元咒), or --spell huti (先天八卦护体)."
      );
    }
    const spell = SHUSHAN_SPELLS[spellId];
    if (player.stats.neili < spell.neili_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `${spell.name[lang]} (${spellId}) requires ${spell.neili_cost} Neili (you have ${player.stats.neili}).`,
        "Use attack or flee."
      );
    }
  }

  const events = [];
  const isNewCombat = !existingCombat;
  let combat = existingCombat;

  if (isNewCombat) {
    combat = {
      npc_id: npcId,
      mode,
      round: 0,
      player_busy: 0,
      npc_busy: 0,
      enemy_initiative: false,
      boss_cleave_used: false,
      boss_recover_used: false,
      debuff: null,
    };

    // Hand off pre-combat tactical debuff into active_combat.debuff and stop 2-ke timer
    if (npcState.tactical_debuff) {
      const td = npcState.tactical_debuff;
      npcState.tactical_debuff = null;

      if (td.type === "ambush") {
        const pct = td.critical ? 0.3 : 0.2;
        const dmg = Math.max(1, Math.floor(npcState.hp_max * pct));
        npcState.hp = Math.max(1, npcState.hp - dmg);
        combat.npc_busy = 1;
        combat.debuff = { type: "ambush", upfront_damage: dmg };
      } else if (td.type === "impaired") {
        combat.debuff = { type: "impaired", penalty: td.critical ? 6 : 4, segments_left: 2 };
      } else if (td.type === "unbalanced") {
        combat.npc_busy = 1;
        combat.debuff = { type: "unbalanced", dmg_mult: 0.75 };
      }
      events.push({
        type: EVENT_TYPES.AMBUSH_TRIGGERED,
        npc_id: npcId,
        tactic: td.type,
        voice: npcTpl.voice[lang] ?? npcTpl.voice.zh,
      });
    } else if (npcState.alerted) {
      if (npcState.fumble_initiative && !immortal) {
        combat.enemy_initiative = true;
      }
      npcState.fumble_initiative = false;
      events.push({
        type: EVENT_TYPES.AMBUSH_SPOTTED,
        npc_id: npcId,
        enemy_initiative: combat.enemy_initiative,
        voice: npcTpl.voice[lang] ?? npcTpl.voice.zh,
      });
    }

    // Apply IF-branch downstream consequences to major story fights
    const fl = save.world.flags || {};
    const ifModifiers = [];
    if (npcId === "yue_buqun" && fl.fuwei_saved) {
      combat.if_eff_penalty = 4;
      ifModifiers.push("fuwei_saved: Yue Buqun failed to obtain the Bixie Manual (-4 eff)");
    } else if (npcId === "zuo_lengchan") {
      let penalty = 0;
      if (fl.liu_qu_saved) {
        penalty += 3;
        ifModifiers.push("liu_qu_saved: Hengshan stood firm after Liu Zhengfeng survived (-3 eff)");
      }
      if (fl.hengshan_abbot_entrust) {
        penalty += 2;
        ifModifiers.push("hengshan_abbot_entrust: Northern Hengshan unites against Songshan hegemony (-2 eff)");
      }
      if (penalty > 0) combat.if_eff_penalty = penalty;
    } else if (npcId === "dongfang_bubai") {
      let penalty = 0;
      if (fl.meizhuang_cleared || fl.ren_woxing_freed) {
        penalty += 4;
        const chip = Math.floor(npcState.hp_max * 0.15);
        npcState.hp = Math.max(1, npcState.hp - chip);
        ifModifiers.push(`meizhuang_cleared: Ren Woxing & Xiang Wentian flank Dongfang Bubai (-4 eff, -${chip} HP)`);
      }
      if (fl.heimuya_assault) {
        penalty += 2;
        const chip2 = Math.floor(npcState.hp_max * 0.10);
        npcState.hp = Math.max(1, npcState.hp - chip2);
        ifModifiers.push(`heimuya_assault: Joint assault on Black Wood Cliff disrupts Dongfang Bubai (-2 eff, -${chip2} HP)`);
      }
      if (penalty > 0) combat.if_eff_penalty = penalty;
    } else if (npcId === "huang_shang") {
      const broken = ["fuwei_saved", "liu_qu_saved", "yue_exposed", "songshan_cleared", "shaolin_three_duels"].filter((k) => fl[k]);
      if (broken.length > 0) {
        combat.if_eff_penalty = broken.length * 2;
        const hpCut = Math.floor(npcState.hp_max * broken.length * 0.08);
        npcState.hp = Math.max(1, npcState.hp - hpCut);
        ifModifiers.push(
          `disrupted_schemes(${broken.join(",")}): Huang Shang's centuries-old Jianghu web weakened (-${combat.if_eff_penalty} eff, -${hpCut} HP)`
        );
      }
    }
    if (ifModifiers.length > 0) {
      combat.if_modifiers = ifModifiers;
    }

    save.world.active_combat = combat;
  }

  // Deduct per-segment stamina/food (Sword Immortal is immune to food drain)
  if (!immortal) {
    player.stats.food = Math.max(0, player.stats.food - 2);
  }
  player.stats.jingli = Math.max(0, player.stats.jingli - 4);
  advanceTime(save.world, player, 1, { inCombat: true, worldData });

  const exchanges = [];
  let segmentOutcome = "ongoing";
  let rewards = null;
  let ceilingEffectTriggered = false;
  const revealedNpcs =
    action === "yujian" || action === "dao" ? revealImmortalToRoomNpcs(save, player.room_id) : [];

  if (action === "flee") {
    const rate = calcFleeRate({ player, npcTpl, activeCombat: combat, stance });
    const fled = rng.next("flee") < rate;
    if (fled) {
      save.world.active_combat = null;
      restoreNpcFull(npcState, npcTpl);
      events.push({
        type: EVENT_TYPES.COMBAT_FLEE,
        success: true,
        npc_id: npcId,
        method: immortal ? "sword_flight" : "footwork",
      });
      segmentOutcome = "fled";
    } else {
      const strike = resolveNpcStrike({
        player,
        npcState,
        npcTpl,
        activeCombat: combat,
        stance,
        rng,
        worldData,
      });
      exchanges.push(strike);
      events.push({
        type: EVENT_TYPES.COMBAT_FLEE,
        success: false,
        npc_id: npcId,
        strike,
      });
      if (!immortal && mode === "kill" && player.stats.hp <= 0) {
        events.push(...handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }));
        segmentOutcome = "player_defeated";
      } else if (!immortal && mode === "spar" && player.stats.hp <= Math.floor(player.stats.hp_max * 0.1)) {
        save.world.active_combat = null;
        restoreNpcFull(npcState, npcTpl);
        events.push({ type: EVENT_TYPES.COMBAT_SPAR_END, winner: npcId });
        segmentOutcome = "spar_loss";
      }
    }
  } else {
    const isSingleBurst =
      action === "perform" || action === "yujian" || (action === "dao" && spellId === "wulei");
    const maxExchanges = isSingleBurst ? 1 : rng.int(3, 5, "segment_len");
    let enemyFirstPending = immortal ? false : combat.enemy_initiative;
    combat.enemy_initiative = false;

    for (let i = 0; i < maxExchanges; i += 1) {
      combat.round += 1;

      const runEnemyTurn = () => {
        if (combat.npc_busy > 0) {
          combat.npc_busy -= 1;
          exchanges.push({ actor: "npc", skipped: "busy", npc_busy_left: combat.npc_busy });
          return false;
        }
        const nStrike = resolveNpcStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          rng,
          worldData,
        });
        exchanges.push(nStrike);
        if (nStrike.boss_skill) {
          events.push({
            type: EVENT_TYPES.COMBAT_BOSS_SKILL,
            skill: nStrike.boss_skill,
            npc_id: npcId,
            strike: nStrike,
          });
        }
        if (isNpcDefeated(mode, npcTpl, npcState)) {
          const vRes = handleVictory({ save, npcState, npcTpl, combat, worldData, config, rng, lang });
          events.push(...vRes.events);
          segmentOutcome = vRes.outcome;
          rewards = vRes.rewards;
          return true;
        }
        if (!immortal && mode === "kill" && player.stats.hp <= 0) {
          events.push(...handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }));
          segmentOutcome = "player_defeated";
          return true;
        }
        if (!immortal && mode === "spar" && player.stats.hp <= Math.floor(player.stats.hp_max * 0.1)) {
          save.world.active_combat = null;
          restoreNpcFull(npcState, npcTpl);
          const sparRewards = grantMasterLinDailySpar(save, npcState, npcTpl);
          if (sparRewards) rewards = sparRewards;
          events.push({ type: EVENT_TYPES.COMBAT_SPAR_END, winner: npcId, rewards: sparRewards });
          segmentOutcome = "spar_loss";
          return true;
        }
        return false;
      };

      if (enemyFirstPending && i === 0) {
        enemyFirstPending = false;
        if (runEnemyTurn()) break;
      }

      // Player turn
      if (i === 0 && action === "exert") {
        player.stats.neili -= 15;
        const before = player.stats.hp;
        player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + 35);
        exchanges.push({
          actor: "player",
          action: "exert",
          heal: player.stats.hp - before,
          player_hp: player.stats.hp,
        });
      } else if (i === 0 && action === "yujian") {
        const yStrike = resolvePlayerFlyingSwordStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          rng,
          worldData,
        });
        exchanges.push(yStrike);
        ceilingEffectTriggered = true;
        if (isNpcDefeated(mode, npcTpl, npcState)) {
          const vRes = handleVictory({ save, npcState, npcTpl, combat, worldData, config, rng, lang });
          events.push(...vRes.events);
          segmentOutcome = vRes.outcome;
          rewards = vRes.rewards;
          break;
        }
      } else if (i === 0 && action === "dao") {
        const dStrike = resolvePlayerDaoSpell({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          spellId,
          rng,
          worldData,
        });
        exchanges.push(dStrike);
        if (spellId === "wulei") {
          ceilingEffectTriggered = true;
        }
        if (isNpcDefeated(mode, npcTpl, npcState)) {
          const vRes = handleVictory({ save, npcState, npcTpl, combat, worldData, config, rng, lang });
          events.push(...vRes.events);
          segmentOutcome = vRes.outcome;
          rewards = vRes.rewards;
          break;
        }
      } else {
        const pStrike = resolvePlayerStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          rng,
          isPerform: i === 0 && action === "perform",
          performSpec: activePerformSpec,
          worldData,
        });
        exchanges.push(pStrike);

        if (isNpcDefeated(mode, npcTpl, npcState)) {
          const vRes = handleVictory({ save, npcState, npcTpl, combat, worldData, config, rng, lang });
          events.push(...vRes.events);
          segmentOutcome = vRes.outcome;
          rewards = vRes.rewards;
          break;
        }
      }

      // Single-burst resolution: perform, yujian, and wulei resolve immediately after player's 1st exchange,
      // leaving npc_busy=1 intact as a tactical window.
      if (i === 0 && isSingleBurst) {
        if (action === "yujian" || (action === "dao" && spellId === "wulei")) {
          ceilingEffectTriggered = true;
        }
        break;
      }

      // Enemy turn
      if (runEnemyTurn()) break;

      // Pause early if either side < 30% HP (Sword Immortal is immune to severe injury)
      if (
        i >= 0 &&
        ((!immortal && player.stats.hp < player.stats.hp_max * 0.3) || npcState.hp < npcState.hp_max * 0.3)
      ) {
        break;
      }
    }

    if (save.world.active_combat?.debuff?.type === "impaired") {
      save.world.active_combat.debuff.segments_left -= 1;
      if (save.world.active_combat.debuff.segments_left <= 0) {
        save.world.active_combat.debuff = null;
      }
    }
  }

  if (exchanges.length > 0) {
    events.unshift({
      type: EVENT_TYPES.COMBAT_SEGMENT,
      npc_id: npcId,
      mode,
      stance,
      exchanges,
    });
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories", "story_db"]);

  const data = {
    npc_id: npcId,
    mode,
    stance,
    action,
    outcome: segmentOutcome,
    npc_hp: npcState.alive ? `${npcState.hp}/${npcState.hp_max}` : "0/0",
    rewards,
  };
  if (spellId) {
    data.spell = spellId;
  }
  if (ceilingEffectTriggered) {
    data.ceiling_effect = true;
    data.npc_busy = save.world.active_combat?.npc_busy ?? 0;
  }
  if (revealedNpcs.length > 0) {
    data.revealed_npcs = revealedNpcs;
  }
  if (combat?.if_modifiers?.length) {
    data.if_modifiers = combat.if_modifiers;
  }

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, { force: isNewCombat, lang }),
  });
}
