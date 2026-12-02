import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import {
  calcEffectiveLevel,
  calcHpMax,
  calcMaxNeiliCap,
  calcMaxSkillLevel,
  calcPracticeCost,
} from "../formulas.js";
import { addInvItem } from "../inventory.js";
import { writeMapSvg } from "../map.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  buildNpcTianyanStatus,
  getNumericAttr,
  isShushanImmortal,
  revealImmortalToRoomNpcs,
  SHUSHAN_FOOD_DISPLAY,
  SHUSHAN_PILL_IDS,
  SHUSHAN_PILLS,
  SHUSHAN_SPELLS,
} from "../shushan.js";
import { isNpcVisible } from "../secrets.js";
import { persistSave } from "../storage.js";
import {
  advanceAutonomousWorld,
  AUTONOMOUS_MILESTONE_DAYS,
  ensureStoryDb,
  evaluateMortalLifespan,
  getPlayerAge,
  syncWorldStoryOnTimeAdvance,
} from "../story_db.js";
import { advanceTime, KE_PER_DAY, KE_PER_MONTH, KE_PER_YEAR, START_TOTAL_KE } from "../time.js";

const VALID_SLOTS = new Set(["force", "sword", "dodge"]);
const OUT_OF_COMBAT_DAO_SPELLS = new Set(["qingxin", "huti", "tianyan"]);
const ALCHEMY_ALLOWED_ROOMS = new Set([
  "home",
  "inn",
  "hengyang",
  "xiangyang_lane",
  "luoyang",
  "meizhuang",
  "siguo_cliff",
]);

function isValidAlchemyRoom(room, save) {
  if (ALCHEMY_ALLOWED_ROOMS.has(room.id)) return true;
  if (room.id === "alley" || room.id === "square" || room.id === "road" || room.id === "pharmacy") {
    return false;
  }
  const npcsHere = Object.values(save.world?.npcs || {}).filter(
    (s) => s.alive && s.room_id === room.id && !s.is_companion
  );
  return npcsHere.length === 0;
}

export function handleEnable({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot change enabled martial arts while in combat.",
      "Finish or flee combat first."
    );
  }

  const slot = args[0];
  const skillArg = args[1];
  if (!slot || !VALID_SLOTS.has(slot) || !skillArg) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Invalid arguments for 'enable'.",
      "Use: enable <force|sword|dodge> <skill_id|none>"
    );
  }

  const player = save.player;
  if (skillArg === "none") {
    player.enabled[slot] = null;
  } else {
    const tpl = worldData.skillsById[skillArg];
    if (!tpl || tpl.category !== "special" || tpl.slot !== slot) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Skill '${skillArg}' is not a valid special skill for slot '${slot}'.`,
        "Use: enable <force|sword|dodge> <skill_id|none>"
      );
    }
    const owned = player.skills?.[skillArg];
    if (!owned || owned.level < 1) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `You have not learned '${skillArg}' yet.`,
        "Visit Instructor Lin at Zhenyuan Martial Hall (dojo) and talk to him."
      );
    }
    player.enabled[slot] = skillArg;
  }

  const effLevel = calcEffectiveLevel(player, slot, worldData);
  if (slot === "force") {
    player.jiali = Math.min(player.jiali ?? 0, effLevel + (player.jiali_bonus_max ?? 0));
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      slot,
      enabled: player.enabled[slot],
      effective_level: effLevel,
      jiali: player.jiali,
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleJiali({ args, save, worldData, config, activeSlot }) {
  const raw = args[0];
  const val = raw !== undefined ? Number(raw) : NaN;
  if (!Number.isInteger(val) || val < 0) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid jiali value: ${raw ?? "(none)"}`,
      "Use: jiali <non-negative integer>"
    );
  }

  const player = save.player;
  const effForce = calcEffectiveLevel(player, "force", worldData);
  const maxJiali = effForce + (player.jiali_bonus_max ?? 0);
  if (val > maxJiali) {
    throw new SoftError(
      ERROR_CODES.SKILL_REQUIREMENT_UNMET,
      `Jiali (${val}) cannot exceed your effective Neigong jiali limit (${maxJiali}).`,
      `Set jiali between 0 and ${maxJiali}.`
    );
  }

  player.jiali = val;
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      jiali: val,
      max_jiali: maxJiali,
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleRest({ save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot rest while in combat.",
      "Finish or flee combat first."
    );
  }

  const player = save.player;
  const immortal = isShushanImmortal(player);
  const room = worldData.roomsById[player.room_id];
  if (!room.can_rest) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "You cannot rest in this location.",
      "Rest at Humble Cottage (home), Bluestone Square (square), Zhenyuan Martial Hall (dojo), East Village Well (well), or Yuelai Inn (inn)."
    );
  }

  const events = [];
  let data;

  if (room.rest_cost && room.rest_cost > 0) {
    if (player.silver < room.rest_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Resting at Yuelai Inn costs ${room.rest_cost} silver (you have ${player.silver}).`,
        "Nap for free at Humble Cottage, Bluestone Square, Martial Hall, or Well."
      );
    }
    player.silver -= room.rest_cost;
    const timeRes = advanceTime(save.world, player, 16, { inCombat: false, worldData });
    events.push(...timeRes.events);

    player.stats.hp = player.stats.hp_max;
    player.stats.neili = player.stats.neili_max;
    player.stats.jingli = player.stats.jingli_max;
    player.stats.food = immortal ? SHUSHAN_FOOD_DISPLAY : 100;
    data = { rest_type: "inn", cost: room.rest_cost, shichen: 2 };
  } else {
    if (!immortal && player.stats.food < 10) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "You are too hungry to nap (requires food >= 10).",
        "Drink from your water_flask or eat rations first."
      );
    }
    if (!immortal) {
      player.stats.food -= 10;
    }
    const beforeHp = player.stats.hp;
    const healAmt = Math.floor(player.stats.hp_max * 0.3);
    player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + healAmt);
    const timeRes = advanceTime(save.world, player, 16, { inCombat: false, worldData });
    events.push(...timeRes.events);

    data = {
      rest_type: "free_nap",
      cost: 0,
      shichen: 2,
      hp_gained: player.stats.hp - beforeHp,
    };
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  if (storySync.progressed.length > 0) {
    data.world_events = storySync.progressed;
  }

  const lifeRes = evaluateMortalLifespan(save, { rng, lang });
  let worldEnding = null;
  if (lifeRes.died) {
    worldEnding = lifeRes.world_ending;
    data.game_ended = true;
    data.world_ending = worldEnding;
    events.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      world_ending: true,
      ending_id: worldEnding.id,
      ending_name: worldEnding.name,
      age_at_death: lifeRes.age,
      detail: worldEnding.summary,
    });
  } else if (storySync.world_ending) {
    worldEnding = storySync.world_ending;
    data.game_ended = true;
    data.world_ending = worldEnding;
    events.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      world_ending: true,
      ending_id: worldEnding.id,
      ending_name: worldEnding.name,
      detail: worldEnding.summary,
    });
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(
    activeSlot,
    save,
    worldEnding || storySync.changed ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]
  );

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, {
      force: Boolean(worldEnding),
      lang,
      ended: Boolean(worldEnding),
    }),
  });
}

export function handleExert({ args, flags = {}, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Use 'fight <npc_id> --action exert' (or --action dao for Shushan spells) during combat.",
      "Run: fight <npc_id> --action exert"
    );
  }

  const sub = args[0];
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const immortal = isShushanImmortal(player);

  if (OUT_OF_COMBAT_DAO_SPELLS.has(sub)) {
    if (!immortal) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `Daoist spell '${sub}' can only be cast by a Shushan Sword Immortal.`,
        "Use: exert recover"
      );
    }

    const spell = SHUSHAN_SPELLS[sub];
    let targetNpcId = null;
    let targetState = null;
    let targetTpl = null;

    if (sub === "tianyan") {
      targetNpcId = args[1] || flags.target || null;
      if (!targetNpcId) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          "Heavenly Eye Sense (tianyan) requires specifying an in-room target NPC; it will not activate without a target.",
          "Use: exert tianyan <npc_id>"
        );
      }
      targetState = save.world.npcs?.[targetNpcId];
      targetTpl = worldData.npcsById?.[targetNpcId];
      if (!targetState || !targetTpl || !targetState.alive || targetState.room_id !== player.room_id || !isNpcVisible(targetTpl, save)) {
        throw new SoftError(
          ERROR_CODES.ENTITY_NOT_FOUND,
          `Target NPC '${targetNpcId}' is not present here.`,
          "Run: look"
        );
      }
      if (targetNpcId === "ren_woxing" && !save.world.flags?.meizhuang_cleared) {
        throw new SoftError(
          ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
          "Ren Woxing is sealed in the Plum Manor dungeon and cannot be observed before clearing the manor.",
          "Defeat Huangzhonggong at Plum Manor (meizhuang) first."
        );
      }
    }

    if (player.stats.neili < spell.neili_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `${spell.name[lang]} (${sub}) requires ${spell.neili_cost} Neili (you have ${player.stats.neili}).`,
        "Meditate or rest to restore Neili."
      );
    }

    player.stats.neili -= spell.neili_cost;
    let data;

    if (sub === "qingxin") {
      const beforeHp = player.stats.hp;
      const beforeJingli = player.stats.jingli;
      player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + spell.heal_hp);
      player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + spell.heal_jingli);
      data = {
        action: "dao_spell",
        spell_id: "qingxin",
        spell_name: spell.name[lang],
        neili_cost: spell.neili_cost,
        hp_gained: player.stats.hp - beforeHp,
        jingli_gained: player.stats.jingli - beforeJingli,
      };
    } else if (sub === "huti") {
      player.dao_shield = spell.shield_charges;
      data = {
        action: "dao_spell",
        spell_id: "huti",
        spell_name: spell.name[lang],
        neili_cost: spell.neili_cost,
        dao_shield: player.dao_shield,
      };
    } else if (sub === "tianyan") {
      const targetStatus = buildNpcTianyanStatus(targetTpl, targetState, worldData, lang);
      data = {
        action: "dao_spell",
        spell_id: "tianyan",
        spell_name: spell.name[lang],
        neili_cost: spell.neili_cost,
        target_npc: targetNpcId,
        target_status: targetStatus,
      };
    }

    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
    if (storySync.progressed.length > 0) {
      data.world_events = storySync.progressed;
    }
    let worldEnding = null;
    if (storySync.world_ending) {
      worldEnding = storySync.world_ending;
      data.game_ended = true;
      data.world_ending = worldEnding;
    }
    if (sub !== "tianyan") {
      const revealedNpcs = revealImmortalToRoomNpcs(save, player.room_id);
      if (revealedNpcs.length > 0) {
        data.revealed_npcs = revealedNpcs;
      }
    }
    player.turn_count = (player.turn_count ?? 0) + 1;
    persistSave(
      activeSlot,
      save,
      storySync.changed || worldEnding ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]
    );

    const exertEvents = [...timeRes.events];
    if (worldEnding) {
      exertEvents.push({
        type: EVENT_TYPES.DEMO_CLEARED,
        world_ending: true,
        ending_id: worldEnding.id,
        ending_name: worldEnding.name,
        detail: worldEnding.summary,
      });
    }

    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      events: exertEvents,
      data,
      gmHint: maybeGmHint(player, config, { force: Boolean(worldEnding), lang, ended: Boolean(worldEnding) }),
    });
  }

  if (sub !== "recover") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Unknown exert subcommand: ${sub ?? "(none)"}`,
      immortal ? "Use: exert <recover|qingxin|huti|tianyan <npc_id>>" : "Use: exert recover"
    );
  }

  const enabledForceTpl = player.enabled?.force ? worldData.skillsById[player.enabled.force] : null;
  if (!enabledForceTpl || enabledForceTpl.unlocks_exert !== "recover") {
    throw new SoftError(
      ERROR_CODES.SKILL_REQUIREMENT_UNMET,
      "You must enable a special Neigong (tuna_force/zixia_force/yijin_force/xixing_force) before using exert recover.",
      "Run: enable force <skill_id>"
    );
  }
  if (player.stats.neili < 15) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      `exert recover requires 15 Neili (you have ${player.stats.neili}).`,
      "Meditate or rest to restore Neili."
    );
  }

  player.stats.neili -= 15;
  const beforeHp = player.stats.hp;
  player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + 35);

  const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  let worldEnding = null;
  const recoverEvents = [...timeRes.events];
  if (storySync.world_ending) {
    worldEnding = storySync.world_ending;
    recoverEvents.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      world_ending: true,
      ending_id: worldEnding.id,
      ending_name: worldEnding.name,
      detail: worldEnding.summary,
    });
  }
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(
    activeSlot,
    save,
    storySync.changed || worldEnding ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]
  );

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events: recoverEvents,
    data: {
      action: "recover",
      neili_cost: 15,
      hp_gained: player.stats.hp - beforeHp,
      ...(storySync.progressed.length > 0 ? { world_events: storySync.progressed } : {}),
      ...(worldEnding ? { game_ended: true, world_ending: worldEnding } : {}),
    },
    gmHint: maybeGmHint(player, config, { force: Boolean(worldEnding), lang, ended: Boolean(worldEnding) }),
  });
}

export function handleTrain({ args, flags, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot cultivate or practice while in combat.",
      "Finish or flee combat first."
    );
  }

  const player = save.player;
  const immortal = isShushanImmortal(player);
  const room = worldData.roomsById[player.room_id];
  const lang = save.meta.lang === "en" ? "en" : "zh";

  const mode = args[0];
  if (mode === "alchemy") {
    if (!immortal) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        "Only a Shushan Sword Immortal can refine immortal elixirs (train alchemy).",
        "Use: train meditate or train practice"
      );
    }
    if (!isValidAlchemyRoom(room, save)) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "Alchemy requires an inn, home, temporary lodging, or undisturbed wilderness.",
        "Move to Humble Cottage (home), Yuelai Inn (inn), a quiet lodging, or an empty wilderness spot."
      );
    }
    const curTime = save.world.time;
    const monthKey = (curTime.year - 1) * 12 + (curTime.month - 1);
    if (player.last_alchemy_month === monthKey) {
      throw new SoftError(
        ERROR_CODES.QUEST_LIMIT_REACHED,
        "Shushan alchemy can only be performed once per calendar month.",
        "Wait until next month before refining another elixir."
      );
    }

    ensureStoryDb(save);
    player.last_alchemy_month = monthKey;
    const events = [];
    const timeRes = advanceTime(save.world, player, 3 * KE_PER_DAY, { inCombat: false, worldData });
    events.push(...timeRes.events);

    const autoRes = advanceAutonomousWorld(save, { rng, lang });
    let worldEnding = null;
    if (autoRes.world_ending) {
      worldEnding = autoRes.world_ending;
      events.push({
        type: EVENT_TYPES.DEMO_CLEARED,
        world_ending: true,
        ending_id: worldEnding.id,
        ending_name: worldEnding.name,
        detail: worldEnding.summary,
      });
    }

    const chosenId = SHUSHAN_PILL_IDS[rng.int(0, SHUSHAN_PILL_IDS.length - 1, "shushan_alchemy")];
    const pillTpl = SHUSHAN_PILLS[chosenId];
    addInvItem(player, chosenId, 1);

    const pillName = pillTpl.name[lang] ?? pillTpl.name.zh;
    const note =
      lang === "en"
        ? `Refined 1 ${pillName} during 3 days of secluded Shushan alchemy.`
        : `静室开炉炼丹三日，丹成出炉「${pillName}」一枚。`;
    addMemoryEntry(save, "player", note, { pin: false, config, lang });

    events.push({
      type: EVENT_TYPES.TRAIN_COMPLETE,
      mode: "alchemy",
      days_spent: 3,
      pill_id: chosenId,
      pill_name: pillName,
    });

    player.turn_count = (player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "world", "memories", "story_db"]);

    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      events,
      data: {
        mode: "alchemy",
        days_spent: 3,
        pill_id: chosenId,
        pill_name: pillName,
        pill_desc: pillTpl.desc[lang] ?? pillTpl.desc.zh,
        game_ended: Boolean(worldEnding),
        world_ending: worldEnding,
      },
      gmHint: maybeGmHint(player, config, {
        force: Boolean(worldEnding),
        lang,
        ended: Boolean(worldEnding),
      }),
    });
  }

  if (!room.can_train) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "This location is too noisy or unsafe for cultivation.",
      "Train at Humble Cottage (home), Yuelai Inn (inn), or Zhenyuan Martial Hall (dojo)."
    );
  }

  if (mode !== "meditate" && mode !== "practice") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid train mode: ${mode ?? "(none)"}`,
      "Use: train <meditate|practice|alchemy> [--skill <id>] [--shichen <1-6>] [--days <n>|--months <n>|--years <n>]"
    );
  }

  const hasDays = flags.days !== undefined;
  const hasMonths = flags.months !== undefined;
  const hasYears = flags.years !== undefined;
  const longUnitCount = [hasDays, hasMonths, hasYears].filter(Boolean).length;

  if (longUnitCount > 0 && mode !== "meditate") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Long-term seclusion (--days/--months/--years) is only supported for 'train meditate'.",
      "Use: train meditate --years <1-100>"
    );
  }
  if (longUnitCount > 1 || (longUnitCount > 0 && flags.shichen !== undefined)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Specify only one duration option at a time (--shichen, --days, --months, or --years)."
    );
  }

  const isSeclusion = longUnitCount === 1;
  let seclusionSpec = null;
  let shichen = 1;

  if (isSeclusion) {
    if (hasDays) {
      const n = Number(flags.days);
      if (!Number.isInteger(n) || n < 1 || n > 360) {
        throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid --days value: ${flags.days}`, "Specify an integer between 1 and 360.");
      }
      seclusionSpec = { unit: "days", count: n, deltaKe: n * KE_PER_DAY };
    } else if (hasMonths) {
      const n = Number(flags.months);
      if (!Number.isInteger(n) || n < 1 || n > 600) {
        throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid --months value: ${flags.months}`, "Specify an integer between 1 and 600.");
      }
      seclusionSpec = { unit: "months", count: n, deltaKe: n * KE_PER_MONTH };
    } else {
      const n = Number(flags.years);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid --years value: ${flags.years}`, "Specify an integer between 1 and 100.");
      }
      seclusionSpec = { unit: "years", count: n, deltaKe: n * KE_PER_YEAR };
    }
  } else {
    shichen = flags.shichen !== undefined ? Number(flags.shichen) : 1;
    if (!Number.isInteger(shichen) || shichen < 1 || shichen > 6) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid --shichen value: ${flags.shichen}`,
        "Specify an integer between 1 and 6."
      );
    }
    if (!immortal && (player.stats.food <= 0 || player.stats.jingli <= 0)) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "You are exhausted or starving (food == 0 or jingli == 0) and cannot train.",
        "Eat rations, drink water, or rest first."
      );
    }
  }

  const events = [];
  let completedShichen = 0;
  let interrupted = false;
  let worldEnding = null;
  let data;

  if (mode === "meditate" && isSeclusion) {
    ensureStoryDb(save);
    const startTotalKe = save.world.time?.total_ke ?? START_TOTAL_KE;
    const targetTotalKe = startTotalKe + seclusionSpec.deltaKe;
    const milestoneKes = AUTONOMOUS_MILESTONE_DAYS.map((d) => START_TOTAL_KE + d * KE_PER_DAY);
    const progressedEvents = [];

    const age70Ke = !immortal
      ? START_TOTAL_KE + Math.max(0, 70 - (Number.isInteger(player.starting_age) ? player.starting_age : 18)) * KE_PER_YEAR
      : null;

    while ((save.world.time?.total_ke ?? START_TOTAL_KE) < targetTotalKe) {
      const curKe = save.world.time?.total_ke ?? START_TOTAL_KE;
      let nextKe = targetTotalKe;
      const nextMilestoneKe = milestoneKes.find((mk) => mk > curKe && mk <= targetTotalKe);
      if (nextMilestoneKe !== undefined && nextMilestoneKe < nextKe) {
        nextKe = nextMilestoneKe;
      }
      if (!immortal) {
        const curAge = getPlayerAge(save);
        if (typeof curAge === "number" && curAge >= 70) {
          const nextMonthIdx = Math.max(0, Math.floor((curKe - START_TOTAL_KE) / KE_PER_MONTH)) + 1;
          const nextMonthKe = START_TOTAL_KE + nextMonthIdx * KE_PER_MONTH;
          if (nextMonthKe > curKe && nextMonthKe < nextKe) {
            nextKe = nextMonthKe;
          }
        } else if (age70Ke !== null && age70Ke > curKe && age70Ke < nextKe) {
          nextKe = age70Ke;
        }
      }
      const stepKe = nextKe - curKe;

      const tRes = advanceTime(save.world, player, stepKe, { inCombat: false, worldData });
      events.push(...tRes.events);

      const lifeRes = evaluateMortalLifespan(save, { rng, lang });
      if (lifeRes.died) {
        worldEnding = lifeRes.world_ending;
        events.push({
          type: EVENT_TYPES.DEMO_CLEARED,
          world_ending: true,
          ending_id: worldEnding.id,
          ending_name: worldEnding.name,
          age_at_death: lifeRes.age,
          detail: worldEnding.summary,
        });
        break;
      }

      const autoRes = advanceAutonomousWorld(save, { rng, lang });
      if (autoRes.progressed.length > 0) {
        progressedEvents.push(...autoRes.progressed);
      }
      if (autoRes.world_ending) {
        worldEnding = autoRes.world_ending;
        events.push({
          type: EVENT_TYPES.DEMO_CLEARED,
          world_ending: true,
          ending_id: worldEnding.id,
          ending_name: worldEnding.name,
          detail: worldEnding.summary,
        });
        break;
      }
    }

    const actualKeElapsed = (save.world.time?.total_ke ?? startTotalKe) - startTotalKe;
    const actualDaysElapsed = Math.floor(actualKeElapsed / KE_PER_DAY);
    const actualYearsElapsed = Number((actualDaysElapsed / 360).toFixed(2));

    if (immortal) {
      player.stats.hp = player.stats.hp_max;
      player.stats.neili = player.stats.neili_max;
      player.stats.jingli = player.stats.jingli_max;
      player.stats.food = SHUSHAN_FOOD_DISPLAY;
    } else {
      const maxNeiliCap = calcMaxNeiliCap(player, worldData);
      if (player.stats.neili_max < maxNeiliCap) {
        player.stats.neili_max = Math.min(maxNeiliCap, player.stats.neili_max + Math.max(4, actualDaysElapsed * 2));
        const newHpMax = calcHpMax(player.attrs.con, player.stats.neili_max);
        if (newHpMax > player.stats.hp_max) player.stats.hp_max = newHpMax;
      }
      player.stats.hp = player.stats.hp_max;
      player.stats.neili = player.stats.neili_max;
      player.stats.jingli = player.stats.jingli_max;
      player.stats.food = 80;
    }

    events.push({
      type: EVENT_TYPES.TRAIN_COMPLETE,
      mode: "seclusion",
      actual_days: actualDaysElapsed,
      actual_years: actualYearsElapsed,
      game_ended: Boolean(worldEnding),
    });

    data = {
      mode: "seclusion",
      requested_duration: { [seclusionSpec.unit]: seclusionSpec.count },
      actual_days_elapsed: actualDaysElapsed,
      actual_years_elapsed: actualYearsElapsed,
      age: getPlayerAge(save),
      full_restore: true,
      world_events: progressedEvents,
      game_ended: Boolean(worldEnding),
      world_ending: worldEnding,
    };
  } else if (mode === "meditate") {
    // Shushan Sword Immortal: meditating 1 shichen fully restores HP, Neili, and Jingli;
    // immune to food/jingli drain and qi deviation.
    if (immortal) {
      const timeRes = advanceTime(save.world, player, 8 * shichen, { inCombat: false, worldData });
      events.push(...timeRes.events);

      const hpGain = player.stats.hp_max - player.stats.hp;
      const neiliGain = player.stats.neili_max - player.stats.neili;
      const jingliGain = player.stats.jingli_max - player.stats.jingli;

      player.stats.hp = player.stats.hp_max;
      player.stats.neili = player.stats.neili_max;
      player.stats.jingli = player.stats.jingli_max;
      player.stats.food = SHUSHAN_FOOD_DISPLAY;
      completedShichen = shichen;

      events.push({
        type: EVENT_TYPES.TRAIN_COMPLETE,
        mode: "meditate",
        shichen: completedShichen,
        full_restore: true,
        delta: { hp: hpGain, neili: neiliGain, jingli: jingliGain },
      });

      data = {
        mode: "meditate",
        completed_shichen: completedShichen,
        full_restore: true,
        hp_restored: hpGain,
        neili_restored: neiliGain,
        jingli_restored: jingliGain,
        neili_max: player.stats.neili_max,
        max_neili_cap: calcMaxNeiliCap(player, worldData),
      };
    } else {
      const maxNeiliCap = calcMaxNeiliCap(player, worldData);
      if (player.stats.neili >= player.stats.neili_max && player.stats.neili_max >= maxNeiliCap) {
        throw new SoftError(
          ERROR_CODES.SKILL_REQUIREMENT_UNMET,
          `Your Neili and Neili cap are already full (${player.stats.neili}/${player.stats.neili_max}, cap ${maxNeiliCap}).`,
          "Practice basic_force or tuna_force to raise your Neili cap."
        );
      }

      let neiliCapGain = 0;
      let hpMaxGain = 0;

      for (let i = 1; i <= shichen; i += 1) {
        if (player.stats.food < 15 || player.stats.jingli < 10) {
          if (i === 1) {
            throw new SoftError(
              ERROR_CODES.INSUFFICIENT_RESOURCE,
              "Insufficient Food (need 15) or Jingli (need 10) to meditate.",
              "Eat rations, drink water, or rest first."
            );
          }
          interrupted = true;
          events.push({
            type: EVENT_TYPES.TRAIN_INTERRUPT,
            reason: "insufficient_resource",
            detail: `Meditation interrupted after ${completedShichen} shichen due to hunger or fatigue.`,
            delta: { neili_max: neiliCapGain, hp_max: hpMaxGain },
          });
          break;
        }

        if (player.stats.neili >= player.stats.neili_max && player.stats.neili_max >= maxNeiliCap) {
          interrupted = true;
          events.push({
            type: EVENT_TYPES.TRAIN_INTERRUPT,
            reason: "cap_reached",
            detail: `Meditation stopped after ${completedShichen} shichen as Neili reached its current limit.`,
            delta: { neili_max: neiliCapGain, hp_max: hpMaxGain },
          });
          break;
        }

        player.stats.food -= 15;
        player.stats.jingli -= 10;
        const timeRes = advanceTime(save.world, player, 8, { inCombat: false, worldData });
        events.push(...timeRes.events);

        if (rng.next("qi_deviation") < 0.02) {
          interrupted = true;
          player.stats.hp = Math.max(1, player.stats.hp - 15);
          player.stats.neili = Math.floor(player.stats.neili / 2);
          events.push({
            type: EVENT_TYPES.QI_DEVIATION,
            detail: "Qi deviated during meditation (-15 HP, Neili halved)!",
            delta: { hp: -15 },
          });
          break;
        }

        if (player.stats.neili_max < maxNeiliCap) {
          const enabledForceTpl = player.enabled?.force ? worldData.skillsById[player.enabled.force] : null;
          const gain =
            enabledForceTpl && enabledForceTpl.category === "special" && enabledForceTpl.slot === "force"
              ? 8 + Math.floor(player.attrs.con / 10) + ((enabledForceTpl.tier ?? 1) - 1) * 2
              : 4;
          const oldNeiliMax = player.stats.neili_max;
          const newNeiliMax = Math.min(maxNeiliCap, oldNeiliMax + gain);
          const actualGain = newNeiliMax - oldNeiliMax;
          player.stats.neili_max = newNeiliMax;
          neiliCapGain += actualGain;

          const oldHpMax = player.stats.hp_max;
          const newHpMax = calcHpMax(player.attrs.con, newNeiliMax);
          const hpDelta = newHpMax - oldHpMax;
          if (hpDelta > 0) {
            player.stats.hp_max = newHpMax;
            player.stats.hp = Math.min(newHpMax, player.stats.hp + hpDelta);
            hpMaxGain += hpDelta;
          }
        }

        // Every completed shichen refills current neili to neili_max
        player.stats.neili = player.stats.neili_max;
        completedShichen += 1;
      }

      if (!interrupted) {
        events.push({
          type: EVENT_TYPES.TRAIN_COMPLETE,
          mode: "meditate",
          shichen: completedShichen,
          delta: { neili_max: neiliCapGain, hp_max: hpMaxGain },
        });
      }

      data = {
        mode: "meditate",
        completed_shichen: completedShichen,
        neili_max_gain: neiliCapGain,
        hp_max_gain: hpMaxGain,
        neili_max: player.stats.neili_max,
        max_neili_cap: maxNeiliCap,
      };
    }
  } else {
    const skillId = flags.skill;
    if (!skillId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --skill <skill_id> for 'train practice'.",
        "Use: train practice --skill <skill_id> [--shichen <1-6>]"
      );
    }

    const skillTpl = worldData.skillsById[skillId];
    const skillState = player.skills?.[skillId];
    if (!skillTpl || !skillState) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `You do not know skill '${skillId}'.`,
        "Check your known skills with: status"
      );
    }

    const maxLevel = calcMaxSkillLevel(player.exp);
    const skillMaxLevel = skillTpl.max_level ?? 60;
    const baseLevel = skillTpl.base_skill ? (player.skills[skillTpl.base_skill]?.level ?? 0) : skillMaxLevel;
    const effectiveCap = immortal ? skillMaxLevel : Math.min(maxLevel, baseLevel, skillMaxLevel);

    if (skillState.level >= effectiveCap) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `Skill '${skillId}' (${skillState.level}) has reached its current cap (${effectiveCap}).`,
        skillTpl.base_skill && baseLevel < maxLevel
          ? `Raise ${skillTpl.base_skill} first.`
          : "Gain more combat/quest experience to raise your skill cap."
      );
    }

    if (player.potential <= 0) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "You have 0 potential remaining.",
        "Earn potential from daily micro-quests or sparring with Instructor Lin."
      );
    }

    const intVal = getNumericAttr(player, "int", 20);
    const ratePerShichen = 15 + Math.floor(intVal / 2);
    let totalPotentialSpent = 0;
    let levelsGained = 0;

    for (let i = 1; i <= shichen; i += 1) {
      if ((!immortal && player.stats.food < 15) || player.stats.jingli < 12) {
        if (i === 1) {
          throw new SoftError(
            ERROR_CODES.INSUFFICIENT_RESOURCE,
            "Insufficient Food (need 15) or Jingli (need 12) to practice.",
            "Eat rations, drink water, or rest first."
          );
        }
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: "insufficient_resource",
          detail: `Practice interrupted after ${completedShichen} shichen due to hunger or fatigue.`,
          delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
        });
        break;
      }

      if (player.potential <= 0 || skillState.level >= effectiveCap) {
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: player.potential <= 0 ? "out_of_potential" : "cap_reached",
          detail: `Practice stopped after ${completedShichen} shichen.`,
          delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
        });
        break;
      }

      if (!immortal) {
        player.stats.food -= 15;
      }
      player.stats.jingli -= 12;
      const timeRes = advanceTime(save.world, player, 8, { inCombat: false, worldData });
      events.push(...timeRes.events);

      if (!immortal && rng.next("qi_deviation") < 0.02) {
        interrupted = true;
        player.stats.hp = Math.max(1, player.stats.hp - 15);
        player.stats.neili = Math.floor(player.stats.neili / 2);
        events.push({
          type: EVENT_TYPES.QI_DEVIATION,
          detail: "Qi deviated during practice (-15 HP, Neili halved)!",
          delta: { hp: -15 },
        });
        break;
      }

      const potToSpend = Math.min(ratePerShichen, player.potential);
      player.potential -= potToSpend;
      totalPotentialSpent += potToSpend;
      skillState.progress = (skillState.progress ?? 0) + potToSpend;

      while (skillState.level < effectiveCap) {
        const nextCost = calcPracticeCost(skillState.level + 1, intVal, skillTpl.difficulty ?? 1.0);
        if (skillState.progress < nextCost) break;
        skillState.progress -= nextCost;
        skillState.level += 1;
        levelsGained += 1;
      }

      completedShichen += 1;

      if ((player.potential <= 0 || skillState.level >= effectiveCap) && i < shichen) {
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: player.potential <= 0 ? "out_of_potential" : "cap_reached",
          detail: `Practice stopped after ${completedShichen} shichen.`,
          delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
        });
        break;
      }
    }

    if (!interrupted) {
      events.push({
        type: EVENT_TYPES.TRAIN_COMPLETE,
        mode: "practice",
        skill_id: skillId,
        shichen: completedShichen,
        delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
      });
    }

    data = {
      mode: "practice",
      skill_id: skillId,
      completed_shichen: completedShichen,
      potential_spent: totalPotentialSpent,
      levels_gained: levelsGained,
      level: skillState.level,
      progress: skillState.progress,
      effective_cap: effectiveCap,
    };
  }

  let storyChanged = false;
  if (!isSeclusion) {
    const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
    storyChanged = storySync.changed;
    if (storySync.progressed.length > 0) {
      data.world_events = storySync.progressed;
    }

    const lifeRes = evaluateMortalLifespan(save, { rng, lang });
    if (lifeRes.died) {
      worldEnding = lifeRes.world_ending;
      data.game_ended = true;
      data.world_ending = worldEnding;
      events.push({
        type: EVENT_TYPES.DEMO_CLEARED,
        world_ending: true,
        ending_id: worldEnding.id,
        ending_name: worldEnding.name,
        age_at_death: lifeRes.age,
        detail: worldEnding.summary,
      });
    } else if (storySync.world_ending) {
      worldEnding = storySync.world_ending;
      data.game_ended = true;
      data.world_ending = worldEnding;
      events.push({
        type: EVENT_TYPES.DEMO_CLEARED,
        world_ending: true,
        ending_id: worldEnding.id,
        ending_name: worldEnding.name,
        detail: worldEnding.summary,
      });
    }
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(
    activeSlot,
    save,
    isSeclusion || worldEnding || storyChanged ? ["meta", "player", "world", "memories", "story_db"] : ["meta", "player", "world"]
  );

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, {
      force: Boolean(worldEnding),
      lang,
      ended: Boolean(worldEnding),
    }),
  });
}
