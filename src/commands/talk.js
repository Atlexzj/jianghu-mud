import { buildSuccessEnvelope } from "../envelope.js";
import { checkSkillRequirements, getAffinityTier } from "../formulas.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { addInvItem, findInvItem, hasInvItem, removeInvItem } from "../inventory.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { ensureSectData, isFormalSectHighNpc, SECT_SECRET_AFFINITY_MIN, SECTS } from "../sects.js";
import {
  applyPillToNpc,
  decideNpcPillAction,
  getShushanItemTemplate,
  isShushanImmortal,
  NPC_CHERISHED_RECIPIENTS,
  SHUSHAN_PILLS,
} from "../shushan.js";
import { isNpcVisible } from "../secrets.js";
import { persistSave } from "../storage.js";
import { ensureStoryDb, syncWorldStoryOnTimeAdvance } from "../story_db.js";
import { advanceTime } from "../time.js";

function findAvailableQuestsAtNpc(save, npcId, worldData, lang = "zh") {
  const activeIds = new Set((save.world.quests?.active || []).map((q) => q.id));
  const doneToday = new Set(save.world.quests?.completed_today || []);
  const elapsedDays = Math.floor((save.world?.time?.total_ke ?? 0) / 96);
  const db = ensureStoryDb(save);
  const available = [];
  for (const q of worldData.quests || []) {
    if (q.giver !== npcId) continue;
    if (activeIds.has(q.id)) continue;
    if (q.type !== "story_branch" && doneToday.has(q.id)) continue;
    if (q.type === "story_branch") {
      const node = db.nodes?.[q.id];
      if (node?.status === "resolved") continue;
      const fl = save.world.flags || {};
      if (q.id === "fuwei_crisis" && elapsedDays < 60 && !fl.fuwei_saved) continue;
      if (q.id === "golden_basin" && elapsedDays < 90 && !fl.liu_qu_saved) continue;
      if (
        q.id === "siguo_sword" &&
        !fl.linghu_siguo_punished &&
        !fl.siguo_cave_found &&
        save.world.npcs?.linghu_chong?.room_id !== "siguo_cliff" &&
        elapsedDays < 105
      ) continue;
      if (
        q.id === "heimuya_battle" &&
        !fl.meizhuang_cleared &&
        !fl.ren_woxing_freed &&
        !fl.shaolin_three_duels &&
        !fl.heimuya_assault
      ) continue;
      if (
        q.id === "palace_finale" &&
        !fl.palace_unlocked &&
        !fl.palace_clue_known &&
        !fl.huang_shang_emerged
      ) continue;
    }
    available.push({
      id: q.id,
      name: q.name?.[lang] ?? q.name?.zh ?? q.id,
      desc: q.desc?.[lang] ?? q.desc?.zh ?? "",
      accept_command: `talk ${npcId} quest`,
    });
  }
  return available;
}

function findCompletableQuestsAtNpc(save, npcId, worldData) {
  const active = save.world.quests?.active || [];
  const matches = [];
  for (const q of active) {
    const tpl = worldData.questsById[q.id];
    if (!tpl) continue;
    if (q.id === "find_sewing_kit" && npcId === "granny_zhang" && hasInvItem(save.player, "sewing_kit")) {
      matches.push({ active: q, tpl });
    } else if (q.id === "deliver_herbs" && npcId === q.recipient && hasInvItem(save.player, "herb_parcel")) {
      matches.push({ active: q, tpl });
    } else if (q.id === "fetch_water" && npcId === "xiaoer" && hasInvItem(save.player, "water_bucket")) {
      matches.push({ active: q, tpl });
    } else if (tpl.type === "story_branch" && npcId === tpl.giver) {
      const targetState = tpl.target_npc ? save.world.npcs?.[tpl.target_npc] : null;
      const fl = save.world.flags || {};
      const done =
        (q.id === "fuwei_crisis" && (Boolean(fl.fuwei_saved) || hasInvItem(save.player, "bixie_manual"))) ||
        (q.id === "golden_basin" && (Boolean(fl.liu_qu_saved) || Boolean(fl.sb_golden_basin_canon))) ||
        (q.id === "siguo_sword" && Boolean(save.player.skills?.dugu_nine_swords || fl.yue_exposed)) ||
        (q.id === "meizhuang_rescue" && (Boolean(fl.meizhuang_cleared) || Boolean(fl.sb_meizhuang_contain))) ||
        (targetState && !targetState.alive) ||
        (q.id === "palace_finale" && Boolean(fl.huang_shang_defeated));
      if (done) {
        matches.push({ active: q, tpl });
      }
    }
  }
  return matches;
}

function handleQuestTalk({ save, npcId, questFilter, worldData, rng, lang }) {
  const events = [];
  const completable = findCompletableQuestsAtNpc(save, npcId, worldData);
  const filteredCompletable = questFilter
    ? completable.filter((c) => c.tpl.id === questFilter)
    : completable;

  // Priority: complete a ready quest first
  if (filteredCompletable.length > 0) {
    const { active, tpl } = filteredCompletable[0];
    const usedToday = save.world.quests.quests_daily_usage?.[tpl.id] ?? 0;
    if (usedToday >= tpl.daily_limit) {
      throw new SoftError(
        ERROR_CODES.QUEST_LIMIT_REACHED,
        `Daily limit (${tpl.daily_limit}) reached for quest '${tpl.id}'.`,
        "Wait until Zi Q1 tomorrow to turn in more."
      );
    }

    if (tpl.item_id) removeInvItem(save.player, tpl.item_id, 1);
    const idx = save.world.quests.active.indexOf(active);
    if (idx !== -1) save.world.quests.active.splice(idx, 1);

    save.world.quests.quests_daily_usage[tpl.id] = usedToday + 1;
    save.player.exp += tpl.rewards.exp;
    save.player.potential += tpl.rewards.potential;
    save.player.silver += tpl.rewards.silver;

    if (save.world.npcs[tpl.giver]) {
      save.world.npcs[tpl.giver].affinity += 2;
    }
    if (active.recipient && active.recipient !== tpl.giver && save.world.npcs[active.recipient]) {
      save.world.npcs[active.recipient].affinity += 1;
    }

    events.push({
      type: EVENT_TYPES.QUEST_COMPLETED,
      quest_id: tpl.id,
      quest_name: tpl.name[lang] ?? tpl.name.zh,
      rewards: { ...tpl.rewards },
    });

    const remaining = findCompletableQuestsAtNpc(save, npcId, worldData).map((c) => c.tpl.id);
    return {
      events,
      data: {
        npc_id: npcId,
        quest_action: "completed",
        quest_id: tpl.id,
        rewards: { ...tpl.rewards },
        remaining_completable: remaining,
      },
    };
  }

  // Otherwise try to accept a quest offered by this NPC
  const offered = worldData.quests.filter((q) => q.giver === npcId);
  const targetTpl = questFilter ? offered.find((q) => q.id === questFilter) : offered[0];

  if (!targetTpl) {
    throw new SoftError(
      ERROR_CODES.QUEST_NOT_ACTIVE,
      `NPC '${npcId}' has no matching quest to accept or turn in.`,
      "Check your active quests with: status"
    );
  }

  const alreadyActive = (save.world.quests?.active || []).some((q) => q.id === targetTpl.id);
  if (alreadyActive) {
    throw new SoftError(
      ERROR_CODES.QUEST_LIMIT_REACHED,
      `Quest '${targetTpl.id}' is already active.`,
      "Complete your current task before accepting it again."
    );
  }

  const usedToday = save.world.quests?.quests_daily_usage?.[targetTpl.id] ?? 0;
  if (usedToday >= targetTpl.daily_limit) {
    throw new SoftError(
      ERROR_CODES.QUEST_LIMIT_REACHED,
      `Daily limit (${targetTpl.daily_limit}) reached for quest '${targetTpl.id}'.`,
      "Try again after Zi Q1 tomorrow."
    );
  }

  if (targetTpl.id === "fuwei_crisis" || targetTpl.id === "golden_basin") {
    const db = ensureStoryDb(save);
    const node = db.nodes?.[targetTpl.id];
    if (node?.status === "dormant") {
      const startTime =
        targetTpl.id === "fuwei_crisis"
          ? (lang === "en" ? "Year 1, Month 5, Day 1 (Day 60)" : "庆历元年五月初一（开局第60日）")
          : (lang === "en" ? "Year 1, Month 6, Day 1 (Day 90)" : "庆历元年六月初一（开局第90日）");
      throw new SoftError(
        ERROR_CODES.QUEST_NOT_ACTIVE,
        lang === "en"
          ? `The '${targetTpl.name.en}' arc has not begun yet (starts around ${startTime}).`
          : `「${targetTpl.name.zh}」风波尚未起势（预计于${startTime}前后开启），眼下四方尚算安稳。`,
        lang === "en"
          ? "Use the calm window to explore cities, train martial arts, or join a sect."
          : "不妨趁此缓冲期逛城、练功、拜师或结交江湖人物。"
      );
    }
    if (node?.status === "resolved") {
      throw new SoftError(
        ERROR_CODES.QUEST_NOT_ACTIVE,
        lang === "en"
          ? `The '${targetTpl.name.en}' arc has already concluded.`
          : `「${targetTpl.name.zh}」风波已经落幕，无法再接取此任务。`
      );
    }
  }
  const flGate = save.world.flags || {};
  const elapsedDaysGate = Math.floor((save.world?.time?.total_ke ?? 0) / 96);
  if (targetTpl.id === "palace_finale" && !flGate.palace_unlocked && !flGate.palace_clue_known && !flGate.huang_shang_emerged) {
    throw new SoftError(
      ERROR_CODES.QUEST_NOT_ACTIVE,
      lang === "en"
        ? "You have not uncovered any clue about the Imperial Inner Sanctum yet."
        : "你尚未查明深宫大内背后的隐秘线索，眼下无法接取此终局委托。",
      lang === "en" ? "Continue investigating Black Wood Cliff or Shaolin secrets first." : "请先推进黑木崖或少林相关线索。"
    );
  }
  if (
    targetTpl.id === "heimuya_battle" &&
    !flGate.meizhuang_cleared &&
    !flGate.ren_woxing_freed &&
    !flGate.shaolin_three_duels &&
    !flGate.heimuya_assault
  ) {
    throw new SoftError(
      ERROR_CODES.QUEST_NOT_ACTIVE,
      lang === "en"
        ? "It is too early to launch the Black Wood Cliff assault before Plum Manor or Shaolin events unfold."
        : "梅庄与少林风云尚未明朗，眼下尚非总攻黑木崖之机。",
      lang === "en" ? "Investigate Plum Manor or talk to gather background first." : "可先普通交谈打听背景，或推进梅庄线。"
    );
  }
  if (
    targetTpl.id === "siguo_sword" &&
    !flGate.linghu_siguo_punished &&
    !flGate.siguo_cave_found &&
    save.world.npcs?.linghu_chong?.room_id !== "siguo_cliff" &&
    elapsedDaysGate < 105
  ) {
    throw new SoftError(
      ERROR_CODES.QUEST_NOT_ACTIVE,
      lang === "en"
        ? "Linghu Chong has not been sent to Repentance Cliff yet."
        : "令狐冲尚未被罚上思过崖面壁，此段奇遇尚未启幕。",
      lang === "en" ? "You can still chat normally with Linghu Chong for background." : "你仍可直接与令狐冲普通交谈打听江湖见闻。"
    );
  }

  const activeEntry = { id: targetTpl.id };
  if (targetTpl.id === "find_sewing_kit") {
    const rooms = targetTpl.spawn_rooms;
    const spawnRoom = rooms[rng.int(0, rooms.length - 1, "sewing_kit_room")];
    if (!Array.isArray(save.world.ground_items[spawnRoom])) {
      save.world.ground_items[spawnRoom] = [];
    }
    save.world.ground_items[spawnRoom].push(targetTpl.item_id);
    activeEntry.spawn_room = spawnRoom;
  } else if (targetTpl.id === "deliver_herbs") {
    const recips = targetTpl.possible_recipients;
    const recipient = recips[rng.int(0, recips.length - 1, "herb_recipient")];
    activeEntry.recipient = recipient;
    addInvItem(save.player, targetTpl.item_id, 1, { undroppable: true });
  } else if (targetTpl.id === "fetch_water") {
    activeEntry.action_room = targetTpl.action_room;
  }

  save.world.quests.active.push(activeEntry);
  const questDetail = {
    ...activeEntry,
    name: targetTpl.name[lang] ?? targetTpl.name.zh,
    item_id: targetTpl.item_id ?? null,
    desc: targetTpl.desc?.[lang] ?? targetTpl.desc?.zh ?? "",
    ...(targetTpl.if_branches ? { if_branches: targetTpl.if_branches } : {}),
  };
  if (targetTpl.id === "fetch_water") {
    questDetail.action_hint = "take water_bucket";
  }

  events.push({
    type: EVENT_TYPES.QUEST_ACCEPTED,
    quest_id: targetTpl.id,
    quest_name: targetTpl.name[lang] ?? targetTpl.name.zh,
    item_id: targetTpl.item_id ?? null,
    desc: targetTpl.desc?.[lang] ?? targetTpl.desc?.zh ?? "",
    ...activeEntry,
  });

  return {
    events,
    data: {
      npc_id: npcId,
      quest_action: "accepted",
      quest: questDetail,
    },
  };
}

export function handleTalk({ args, flags = {}, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot converse normally while in combat.",
      "Finish or flee combat first."
    );
  }

  const npcId = args[0];
  if (!npcId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing npc_id for 'talk'.",
      "Use: talk <npc_id> [quest [quest_id] | teach <skill_id> | give <item_id> | pill <consume|regift> <pill_id> [recipient_id]]"
    );
  }

  const npcState = save.world.npcs?.[npcId];
  const tpl = worldData.npcsById[npcId];
  if (!npcState || !tpl || !npcState.alive || npcState.room_id !== save.player.room_id || !isNpcVisible(tpl, save)) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `NPC '${npcId}' is not present here.`,
      "Run: look"
    );
  }
  const renWoxingImprisoned = npcId === "ren_woxing" && !save.world.flags?.meizhuang_cleared;
  if (renWoxingImprisoned && args[1]) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "Ren Woxing is still locked behind heavy iron bars in the submerged dungeon; you may talk across the bars for background, but cannot free him, exchange items, or train skills yet.",
      "Resolve Huangzhonggong at Plum Manor (meizhuang) first to unlock the dungeon (meizhuang_cleared)."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const events = [];
  let data;

  if (args[1] === "quest") {
    const qRes = handleQuestTalk({
      save,
      npcId,
      questFilter: args[2],
      worldData,
      rng,
      lang,
    });
    events.push(...qRes.events);
    data = qRes.data;
  } else if (args[1] === "teach") {
    const skillId = args[2];
    if (!skillId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing skill_id for 'talk <npc_id> teach'.",
        "Use: talk <npc_id> teach <skill_id>"
      );
    }
    const skillTpl = worldData.skillsById?.[skillId];
    if (!skillTpl) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Unknown mortal martial art '${skillId}'.`,
        "Check your known skills with: status"
      );
    }
    const owned = save.player.skills?.[skillId];
    if (!owned || owned.level < 1) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `You have not learned '${skillId}' yet and cannot teach it.`,
        "Check your learned skills with: status"
      );
    }
    if ((npcState.affinity ?? 0) <= -20) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `${tpl.name[lang] ?? tpl.name.zh} is hostile toward you and refuses instruction.`
      );
    }
    if ((npcId === "bandit_boss" || npcId === "huang_shang") && (npcState.affinity ?? 0) < 15) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `${tpl.name[lang] ?? tpl.name.zh} will not accept martial instruction from an enemy.`
      );
    }
    if (!Array.isArray(npcState.learned_skills)) npcState.learned_skills = [];
    const alreadyKnown =
      (tpl.teaches_skills || []).includes(skillId) ||
      (tpl.secret_skills || []).includes(skillId) ||
      npcState.learned_skills.includes(skillId);
    if (alreadyKnown) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `${tpl.name[lang] ?? tpl.name.zh} already knows '${skillId}'.`
      );
    }

    npcState.learned_skills.push(skillId);
    const tier = skillTpl.tier ?? 1;
    const effGain = [0, 1, 2, 3, 5, 7][tier] ?? 2;
    npcState.taught_eff_bonus = Math.min(25, (npcState.taught_eff_bonus ?? 0) + effGain);
    const affGain = [0, 6, 10, 15, 22, 30][tier] ?? 8;
    npcState.affinity = (npcState.affinity ?? 0) + affGain;
    if (tpl.sect_id && SECTS[tpl.sect_id]) {
      ensureSectData(save);
      const ripple = Math.trunc(affGain / 2);
      if (ripple !== 0) {
        save.world.sect_affinity[tpl.sect_id] = (save.world.sect_affinity[tpl.sect_id] ?? 0) + ripple;
      }
    }

    const npcName = tpl.name[lang] ?? tpl.name.zh;
    const skillName = skillTpl.name[lang] ?? skillTpl.name.zh;
    const note =
      lang === "en"
        ? `Taught mortal martial art ${skillName} to ${npcName} (+${affGain} affinity).`
        : `将凡间武艺「${skillName}」传授给${npcName}（好感 +${affGain}）。`;
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
    addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });

    data = {
      npc_id: npcId,
      npc_name: npcName,
      action: "teach",
      skill_id: skillId,
      skill_name: skillName,
      skill_tier: tier,
      affinity_gained: affGain,
      new_affinity: npcState.affinity,
      npc_eff_bonus: npcState.taught_eff_bonus,
      npc_learned_skills: [...npcState.learned_skills],
    };
  } else if (args[1] === "give") {
    const itemId = args[2];
    if (!itemId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing item_id for 'talk <npc_id> give'.",
        "Use: talk <npc_id> give <item_id>"
      );
    }
    const invItem = findInvItem(save.player, itemId);
    if (!invItem) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Item '${itemId}' is not in your bag.`, "Run: bag");
    }
    const itemTpl = worldData.itemsById?.[itemId] ?? getShushanItemTemplate(itemId) ?? save.story_db?.custom_items?.[itemId];
    if (itemTpl?.undroppable || invItem.undroppable || itemTpl?.is_quest_item) {
      throw new SoftError(
        ERROR_CODES.ITEM_UNDROPPABLE,
        `Item '${itemId}' cannot be gifted.`
      );
    }
    const choiceFlag = flags["npc-choice"];
    if (choiceFlag !== undefined && choiceFlag !== "consume" && choiceFlag !== "keep") {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid --npc-choice '${choiceFlag}'.`,
        "Use: --npc-choice consume | keep"
      );
    }

    removeInvItem(save.player, itemId, 1);
    const npcName = tpl.name[lang] ?? tpl.name.zh;
    const itemName = itemTpl ? (itemTpl.name?.[lang] ?? itemTpl.name?.zh ?? itemId) : itemId;
    const pillTpl = SHUSHAN_PILLS[itemId];

    if (pillTpl) {
      const affGain = pillTpl.gift_affinity ?? 35;
      npcState.affinity = (npcState.affinity ?? 0) + affGain;
      if (tpl.sect_id && SECTS[tpl.sect_id]) {
        ensureSectData(save);
        const ripple = Math.trunc(affGain / 2);
        if (ripple !== 0) {
          save.world.sect_affinity[tpl.sect_id] = (save.world.sect_affinity[tpl.sect_id] ?? 0) + ripple;
        }
      }

      let decisionObj;
      if (choiceFlag === "consume") {
        decisionObj = { decision: "consume", intended_recipient: null };
      } else if (choiceFlag === "keep") {
        const rawRecip = NPC_CHERISHED_RECIPIENTS[npcId] ?? null;
        const aliveRecip = rawRecip && save.world.npcs?.[rawRecip]?.alive ? rawRecip : null;
        decisionObj = { decision: "keep_treasure", intended_recipient: aliveRecip };
      } else {
        decisionObj = decideNpcPillAction(tpl, npcState, itemId, rng);
        if (decisionObj.intended_recipient && !save.world.npcs?.[decisionObj.intended_recipient]?.alive) {
          decisionObj.intended_recipient = null;
        }
      }

      if (decisionObj.decision === "consume") {
        const npcBuff = applyPillToNpc(tpl, npcState, itemId, rng);
        const note =
          lang === "en"
            ? `Gifted ${itemName} to ${npcName} (+${affGain} affinity); ${npcName} consumed it immediately.`
            : `赠予${npcName}「${itemName}」（好感 +${affGain}），${npcName}当即服下炼化。`;
        addMemoryEntry(save, "player", note, { pin: false, config, lang });
        addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
        data = {
          npc_id: npcId,
          npc_name: npcName,
          action: "give",
          item_id: itemId,
          item_name: itemName,
          is_shushan_pill: true,
          affinity_gained: affGain,
          new_affinity: npcState.affinity,
          npc_decision: "consume",
          npc_buff_result: npcBuff,
        };
      } else {
        if (!Array.isArray(npcState.personal_treasures)) npcState.personal_treasures = [];
        npcState.personal_treasures.push({
          item_id: itemId,
          item_name: itemName,
          from: save.player.name,
          intended_recipient: decisionObj.intended_recipient,
        });
        const recipName = decisionObj.intended_recipient
          ? (worldData.npcsById?.[decisionObj.intended_recipient]?.name?.[lang] ?? decisionObj.intended_recipient)
          : null;
        const note =
          lang === "en"
            ? `Gifted ${itemName} to ${npcName} (+${affGain} affinity); ${npcName} treasured it${recipName ? ` intending to give it to ${recipName}` : ""}.`
            : `赠予${npcName}「${itemName}」（好感 +${affGain}），${npcName}视若珍宝贴身收好${recipName ? `，意欲转赠${recipName}` : ""}。`;
        addMemoryEntry(save, "player", note, { pin: false, config, lang });
        addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
        data = {
          npc_id: npcId,
          npc_name: npcName,
          action: "give",
          item_id: itemId,
          item_name: itemName,
          is_shushan_pill: true,
          affinity_gained: affGain,
          new_affinity: npcState.affinity,
          npc_decision: "keep_treasure",
          intended_recipient: decisionObj.intended_recipient,
          intended_recipient_name: recipName,
          personal_treasures: [...npcState.personal_treasures],
        };
      }
    } else {
      const affGain = itemTpl?.type === "weapon" ? 10 : itemTpl?.type === "consumable" ? 6 : 4;
      npcState.affinity = (npcState.affinity ?? 0) + affGain;
      const note =
        lang === "en"
          ? `Gifted ${itemName} to ${npcName} (+${affGain} affinity).`
          : `将「${itemName}」赠予${npcName}（好感 +${affGain}）。`;
      addMemoryEntry(save, "player", note, { pin: false, config, lang });
      addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
      data = {
        npc_id: npcId,
        npc_name: npcName,
        action: "give",
        item_id: itemId,
        item_name: itemName,
        is_shushan_pill: false,
        affinity_gained: affGain,
        new_affinity: npcState.affinity,
      };
    }
  } else if (args[1] === "pill") {
    const pillSub = args[2];
    const pillId = args[3];
    if ((pillSub !== "consume" && pillSub !== "regift") || !pillId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Invalid arguments for 'talk <npc_id> pill'.",
        "Use: talk <npc_id> pill <consume|regift> <pill_id> [recipient_npc_id]"
      );
    }
    const treasures = Array.isArray(npcState.personal_treasures) ? npcState.personal_treasures : [];
    const tIdx = treasures.findIndex((t) => t.item_id === pillId);
    if (tIdx === -1) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `${tpl.name[lang] ?? tpl.name.zh} does not hold '${pillId}' in personal_treasures.`
      );
    }
    const [treasureEntry] = treasures.splice(tIdx, 1);
    const pillTpl = SHUSHAN_PILLS[pillId];
    const pillName = pillTpl?.name?.[lang] ?? pillId;
    const npcName = tpl.name[lang] ?? tpl.name.zh;

    if (pillSub === "consume") {
      const npcBuff = applyPillToNpc(tpl, npcState, pillId, rng);
      const note =
        lang === "en"
          ? `${npcName} took out their treasured ${pillName} and consumed it.`
          : `${npcName}取出贴身珍藏的「${pillName}」服下。`;
      addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
      data = {
        npc_id: npcId,
        npc_name: npcName,
        action: "npc_pill_consume",
        pill_id: pillId,
        pill_name: pillName,
        npc_buff_result: npcBuff,
        remaining_treasures: [...treasures],
      };
    } else {
      const recipientId = args[4] || treasureEntry.intended_recipient;
      if (!recipientId) {
        treasures.splice(tIdx, 0, treasureEntry);
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          "Missing recipient_npc_id for 'pill regift'.",
          "Use: talk <npc_id> pill regift <pill_id> <recipient_npc_id>"
        );
      }
      const recipState = save.world.npcs?.[recipientId];
      const recipTpl = worldData.npcsById?.[recipientId];
      if (!recipState || !recipTpl || !recipState.alive || recipientId === npcId) {
        treasures.splice(tIdx, 0, treasureEntry);
        throw new SoftError(
          ERROR_CODES.ENTITY_NOT_FOUND,
          `Valid living recipient NPC '${recipientId}' not found.`
        );
      }

      const choiceFlag = flags["npc-choice"];
      if (choiceFlag !== undefined && choiceFlag !== "consume" && choiceFlag !== "keep") {
        treasures.splice(tIdx, 0, treasureEntry);
        throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid --npc-choice '${choiceFlag}'.`);
      }
      const recipDecision =
        choiceFlag === "consume"
          ? { decision: "consume", intended_recipient: null }
          : choiceFlag === "keep"
            ? { decision: "keep_treasure", intended_recipient: NPC_CHERISHED_RECIPIENTS[recipientId] ?? null }
            : decideNpcPillAction(recipTpl, recipState, pillId, rng);

      const recipName = recipTpl.name[lang] ?? recipTpl.name.zh;
      let recipBuff = null;
      if (recipDecision.decision === "consume") {
        recipBuff = applyPillToNpc(recipTpl, recipState, pillId, rng);
      } else {
        if (!Array.isArray(recipState.personal_treasures)) recipState.personal_treasures = [];
        recipState.personal_treasures.push({
          item_id: pillId,
          item_name: pillName,
          from: npcName,
          intended_recipient: recipDecision.intended_recipient,
        });
      }

      const note =
        lang === "en"
          ? `${npcName} re-gifted treasured ${pillName} to ${recipName}.`
          : `${npcName}将贴身珍藏的「${pillName}」转赠予${recipName}。`;
      addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
      addMemoryEntry(save, `npc:${recipientId}`, note, { pin: false, config, lang });

      data = {
        npc_id: npcId,
        npc_name: npcName,
        action: "npc_pill_regift",
        from_npc: npcId,
        to_npc: recipientId,
        to_npc_name: recipName,
        pill_id: pillId,
        pill_name: pillName,
        recipient_decision: recipDecision.decision,
        ...(recipBuff ? { recipient_buff_result: recipBuff } : {}),
      };
    }
  } else {
    const learnedSkills = [];
    const lockedSkills = [];
    const formalSectMaster = isFormalSectHighNpc(tpl);
    if (Array.isArray(tpl.teaches_skills) && tpl.teaches_skills.length > 0) {
      for (const skillId of tpl.teaches_skills) {
        if (save.player.skills[skillId]) continue;
        const sTpl = worldData.skillsById[skillId];
        if (renWoxingImprisoned) {
          lockedSkills.push({
            skill_id: skillId,
            skill_name: sTpl?.name?.[lang] ?? skillId,
            tier: sTpl?.tier ?? 4,
            missing: [
              lang === "en"
                ? "Ren Woxing is still chained behind iron bars (requires meizhuang_cleared)"
                : "任我行仍被铁锁囚于栅后（须先打通梅庄密道 meizhuang_cleared）",
            ],
          });
          continue;
        }
        if (formalSectMaster && !npcState.inner_disciple) {
          lockedSkills.push({
            skill_id: skillId,
            skill_name: sTpl?.name?.[lang] ?? skillId,
            tier: sTpl?.tier ?? 2,
            missing: ["requires inner disciple (sect apprentice <npc_id> at affinity >= 50)"],
          });
          continue;
        }
        const reqRes = checkSkillRequirements(save.player, sTpl, { innerDisciple: Boolean(npcState.inner_disciple), affinity: npcState.affinity ?? 0 });
        if (!reqRes.met) {
          lockedSkills.push({
            skill_id: skillId,
            skill_name: sTpl?.name?.[lang] ?? skillId,
            tier: sTpl?.tier ?? 1,
            missing: reqRes.missing,
          });
          continue;
        }
        save.player.skills[skillId] = { level: 1, progress: 0 };
        learnedSkills.push(skillId);
      }
      if (learnedSkills.length > 0) {
        const masterName = tpl.name[lang] ?? tpl.name.zh;
        const skillNames = learnedSkills
          .map((sid) => worldData.skillsById[sid]?.name?.[lang] ?? sid)
          .join(lang === "en" ? ", " : "、");
        const note =
          lang === "en"
            ? `Learned ${skillNames} from ${masterName}.`
            : `得${masterName}指点，习得${skillNames}。`;
        addMemoryEntry(save, "player", note, { pin: false, config, lang });
        addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
      }
    }

    if (npcId === "granny_zhang" && npcState.affinity >= 10 && !npcState.daily_gift_done) {
      npcState.daily_gift_done = true;
      addInvItem(save.player, "ration", 1);
      events.push({
        type: EVENT_TYPES.AFFINITY_PERK,
        perk: "daily_gift",
        npc_id: npcId,
        item_id: "ration",
        qty: 1,
        detail: "Granny Zhang slipped a warm pack of travel rations into your hands.",
      });
    }

    if (npcId === "xiaoer" && npcState.affinity >= 10 && !save.world.flags.temple_intel_known) {
      save.world.flags.temple_intel_known = true;
      events.push({
        type: EVENT_TYPES.AFFINITY_PERK,
        perk: "temple_intel",
        npc_id: npcId,
        flag: "temple_intel_known",
        detail: "Xiao'er whispered the Ruined Temple bandit's weakness (one-time DC -2 on tactical check).",
      });
    }

    const fl = save.world.flags || {};
    const ifImpacts = [];
    if (npcId === "lin_zhennan" && fl.fuwei_saved && !fl.fuwei_gratitude_claimed) {
      fl.fuwei_gratitude_claimed = true;
      save.player.silver += 50;
      npcState.affinity += 15;
      ifImpacts.push("fuwei_saved: Lin Zhennan gifted 50 silver in gratitude for saving Fuwei Escort Agency.");
    }
    if ((npcId === "lin_zhennan" || npcId === "lin_pingzhi") && fl.fuwei_saved && !fl.xiangyang_lane_unlocked) {
      fl.xiangyang_lane_unlocked = true;
      ifImpacts.push("xiangyang_lane_unlocked: Out of deep gratitude for saving the Lin family (including Lin Pingzhi), they confide the secret of the ancestral Xiangyang Lane Old House.");
    }
    if (
      npcId === "linghu_chong" &&
      npcState.is_companion &&
      ["fuzhou", "fuzhou_temple", "fuzhou_street"].includes(save.player.room_id) &&
      !fl.xiangyang_lane_unlocked
    ) {
      fl.xiangyang_lane_unlocked = true;
      ifImpacts.push("xiangyang_lane_unlocked: Traveling with Linghu Chong in Fuzhou, you hear of Lin Zhennan's dying words regarding the Xiangyang Lane Old House.");
    }
    if (
      npcId === "linghu_chong" &&
      save.player.room_id === "siguo_cliff" &&
      ((npcState.affinity ?? 0) >= 40 || npcState.is_companion) &&
      !fl.siguo_cave_found
    ) {
      fl.siguo_cave_found = true;
      ifImpacts.push("siguo_cave_found: Drinking with close friend Linghu Chong on Repentance Cliff uncovers the hidden rear cavern and draws out hidden elder Feng Qingyang.");
    }
    let yingyingJustGifted = false;
    if (npcId === "ren_yingying" && fl.liu_qu_saved && !fl.yingying_gift_claimed) {
      fl.yingying_gift_claimed = true;
      yingyingJustGifted = true;
      npcState.affinity += 15;
      addInvItem(save.player, "heiyu_duanxu", 1);
      ifImpacts.push("liu_qu_saved: Ren Yingying deeply appreciates you saving Qu Yang & Liu Zhengfeng (+15 affinity, gifted 1 Jade Dew Elixir).");
    }
    if (npcId === "fangzheng" && fl.yue_exposed) {
      fl.palace_clue_known = true;
      ifImpacts.push("yue_exposed: Abbot Fangzheng confides that the Sunflower Manual originated with an immortal-like Grand Eunuch inside the Imperial Palace.");
    }
    if (npcId === "yue_buqun" && fl.fuwei_saved) {
      ifImpacts.push("fuwei_saved: Yue Buqun's scheme to seize the Bixie Manual via Lin Pingzhi has been foiled.");
    }
    if (npcId === "zuo_lengchan" && fl.liu_qu_saved) {
      ifImpacts.push("liu_qu_saved: Liu Zhengfeng survived; Songshan's intimidation of the Hengshan Sect failed.");
    }
    if (
      npcId === "ren_yingying" &&
      save.player.room_id === "luoyang" &&
      !fl.luzhu_qin_met &&
      (hasInvItem(save.player, "xiaoao_score") || (save.world.npcs?.linghu_chong?.affinity ?? 0) >= 35)
    ) {
      fl.luzhu_qin_met = true;
      if (!yingyingJustGifted) npcState.affinity += 15;
      ifImpacts.push("luzhu_qin_met: In Luoyang's Green Bamboo Lane, Saintess Ren Yingying recognizes your musical bond and shares her trust (+15 affinity).");
    }
    if (npcId === "ren_woxing" && fl.meizhuang_cleared && !fl.ren_woxing_freed) {
      fl.ren_woxing_freed = true;
      if (save.world.npcs?.xiang_wentian) {
        save.world.npcs.xiang_wentian.affinity = (save.world.npcs.xiang_wentian.affinity ?? 0) + 20;
      }
      ifImpacts.push("ren_woxing_freed: You free Ren Woxing from the subterranean West Lake dungeon, setting the Shaolin siege and Black Wood Cliff assault in motion.");
    }
    if (
      (npcId === "fangzheng" || npcId === "ren_woxing") &&
      ["shaolin", "shaolin_gate", "shaolin_damo", "shaolin_sutra"].includes(save.player.room_id) &&
      fl.ren_woxing_freed &&
      !fl.shaolin_siege_started
    ) {
      fl.shaolin_siege_started = true;
      ifImpacts.push("shaolin_siege_started: Orthodox masters and Ren Woxing's allies clash at Shaolin Temple—the Three Duels are about to begin.");
    }
    if (
      npcId === "dingxian" &&
      ["beiyue_hengshan", "hengshan_xuankong", "hengshan_hall"].includes(save.player.room_id) &&
      (fl.huiyan_yilin_saved || fl.shaolin_three_duels) &&
      !fl.hengshan_abbot_entrust
    ) {
      fl.hengshan_abbot_entrust = true;
      ifImpacts.push("hengshan_abbot_entrust: Abbess Dingxian entrusts Northern Hengshan's future to you, weakening Zuo Lengchan's Five Mountains merger plot.");
    }
    if (
      (npcId === "xiang_wentian" || npcId === "ren_woxing") &&
      ["heimuya", "heimuya_hall", "heimuya_garden"].includes(save.player.room_id) &&
      (fl.ren_woxing_freed || fl.shaolin_three_duels) &&
      !fl.heimuya_assault
    ) {
      fl.heimuya_assault = true;
      ifImpacts.push("heimuya_assault: The joint assault on Black Wood Cliff begins—Dongfang Bubai faces a coordinated siege.");
    }

    const availableQuests = findAvailableQuestsAtNpc(save, npcId, worldData, lang);
    const completableQuests = findCompletableQuestsAtNpc(save, npcId, worldData).map(({ tpl }) => ({
      id: tpl.id,
      name: tpl.name?.[lang] ?? tpl.name?.zh ?? tpl.id,
      turn_in_command: `talk ${npcId} quest`,
    }));
    data = {
      npc_id: npcId,
      npc_name: tpl.name[lang] ?? tpl.name.zh,
      voice: tpl.voice[lang] ?? tpl.voice.zh,
      rumor_scope: tpl.rumor_scope ?? "local_only",
      ...((tpl.rumor_scope ?? "local_only") === "local_only"
        ? {
            rumor_note:
              lang === "en"
                ? "This NPC is an ordinary townsperson who only knows local neighborhood affairs; do NOT have them share distant Jianghu faction rumors."
                : "此 NPC 为市井小民/乡野人物，只知本地邻里琐事，不了解远方江湖大势与门派传闻；切勿借其口散布江湖传闻（江湖风声应交由店小二、驿丞或江湖豪客提供）。",
          }
        : {
            known_rumors: (ensureStoryDb(save).rumors || []).slice(-3).map((r) => r.text),
          }),
      ...(tpl.persona ? { persona: tpl.persona } : {}),
      affinity: npcState.affinity,
      affinity_tier: getAffinityTier(npcState.affinity ?? 0)[lang],
      relation: npcState.relation ?? getAffinityTier(npcState.affinity ?? 0).id,
      is_companion: Boolean(npcState.is_companion),
      inner_disciple: Boolean(npcState.inner_disciple),
      ...(tpl.is_sect_steward && tpl.sect_id && SECTS[tpl.sect_id]
        ? {
            sect_steward_info: {
              sect_id: tpl.sect_id,
              sect_name: SECTS[tpl.sect_id].name[lang] ?? SECTS[tpl.sect_id].name.zh,
              current_sect_affinity: (ensureSectData(save), save.world.sect_affinity[tpl.sect_id] ?? 0),
              join_requirements: SECTS[tpl.sect_id].join_requirements,
              low_skills: SECTS[tpl.sect_id].low_skills,
              chores: SECTS[tpl.sect_id].chores.map((c) => c.id),
              hint: "Use: sect info | sect join | sect chore [id] | sect coach | sect learn | sect leave",
            },
          }
        : {}),
      ...(Array.isArray(tpl.secret_skills) && tpl.secret_skills.length > 0
        ? {
            secret_granted: Boolean(npcState.secret_granted),
            can_consult_secret: Boolean(!npcState.secret_granted && (npcState.affinity ?? 0) >= SECT_SECRET_AFFINITY_MIN),
          }
        : {}),
      ...(isShushanImmortal(save.player)
        ? {
            npc_knows_immortal: Boolean(npcState.knows_immortal),
            ...(!npcState.knows_immortal
              ? {
                  perception_note:
                    lang === "en"
                      ? "This NPC believes you are an ordinary mortal Jianghu wanderer; do NOT let them mention flying swords, Daoist magic, or Sword Immortal identity unless revealed."
                      : "【仅GM幕后参考，勿写入正文括号】此 NPC 仅视你为寻常江湖凡人；在玩家主动亮明身份或当面施展仙法前，严禁让其提及飞剑、道法、穿越或剑仙身份。",
                }
              : {}),
          }
        : {}),
      learned_skills: learnedSkills,
      ...(Array.isArray(npcState.learned_skills) && npcState.learned_skills.length > 0
        ? { learned_skills_from_player: npcState.learned_skills }
        : {}),
      ...(Array.isArray(npcState.personal_treasures) && npcState.personal_treasures.length > 0
        ? { personal_treasures: npcState.personal_treasures }
        : {}),
      ...(lockedSkills.length > 0 ? { locked_skills: lockedSkills } : {}),
      ...(renWoxingImprisoned
        ? {
            imprisoned_across_bars: true,
            interaction_restriction:
              lang === "en"
                ? "Ren Woxing is still chained behind heavy iron bars. You may converse across the bars to learn his identity, past, and Sun Moon Cult background, but you cannot unlock the cell (ren_woxing_freed), exchange items, or learn his martial arts until Plum Manor is resolved (meizhuang_cleared)."
                : "任我行仍被精铁牢门与沉重铁链锁于湖底黑牢中。你可隔着铁栅与其交谈，打听其身世渊源、被囚十二载的经过与日月神教旧事；但此刻尚无法开锁救人（不会触发 ren_woxing_freed）、不可递物或请教《吸星大法》等绝学，须先了断梅庄黄钟公一节（meizhuang_cleared）。",
          }
        : {}),
      ...(availableQuests.length > 0 ? { available_quests: availableQuests } : {}),
      ...(completableQuests.length > 0 ? { completable_quests: completableQuests } : {}),
      boss_defeated_celebration: Boolean(fl.boss_defeated),
      ...(ifImpacts.length > 0 ? { if_impacts: ifImpacts } : {}),
      world_if_flags: {
        fuwei_saved: Boolean(fl.fuwei_saved),
        liu_qu_saved: Boolean(fl.liu_qu_saved),
        yue_exposed: Boolean(fl.yue_exposed),
        meizhuang_cleared: Boolean(fl.meizhuang_cleared),
        songshan_cleared: Boolean(fl.songshan_cleared),
        dongfang_defeated: Boolean(fl.dongfang_defeated),
        palace_unlocked: Boolean(fl.palace_unlocked),
        huang_shang_defeated: Boolean(fl.huang_shang_defeated),
      },
    };
  }

  const timeRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);
  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  if (storySync.progressed.length > 0 && data && typeof data === "object") {
    data.world_events = storySync.progressed;
  }
  let worldEnding = null;
  if (storySync.world_ending) {
    worldEnding = storySync.world_ending;
    if (data && typeof data === "object") {
      data.game_ended = true;
      data.world_ending = worldEnding;
    }
    events.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      world_ending: true,
      ending_id: worldEnding.id,
      ending_name: worldEnding.name,
      detail: worldEnding.summary,
    });
  }
  save.player.turn_count = (save.player.turn_count ?? 0) + 1;
  persistSave(
    activeSlot,
    save,
    storySync.changed || worldEnding ? ["meta", "player", "world", "memories", "story_db"] : ["meta", "player", "world", "memories"]
  );

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(save.player, config, { force: Boolean(worldEnding), lang, ended: Boolean(worldEnding) }),
  });
}
