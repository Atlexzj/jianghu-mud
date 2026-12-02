import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  ensureSectData,
  findSectByRoom,
  isFormalSectHighNpc,
  SECT_DAILY_CHORE_CAP,
  SECT_DAILY_COACH_CAP,
  SECT_INNER_AFFINITY_MIN,
  SECT_SECRET_AFFINITY_MIN,
  SECTS,
} from "../sects.js";
import { abandonSectMission, acceptSectMission, checkOuterSkillMasteryGate, completeSectMission, ensureSectMissionState, generateSectMissions } from "../sect_missions.js";
import { isShushanImmortal } from "../shushan.js";
import { isNpcVisible } from "../secrets.js";
import { persistSave } from "../storage.js";
import { syncWorldStoryOnTimeAdvance } from "../story_db.js";
import { advanceTime, KE_PER_DAY } from "../time.js";

function addSectMemory(save, target, text, { pin = true, config, lang }) {
  try {
    addMemoryEntry(save, target, text, { pin, config, lang });
  } catch (err) {
    if (err instanceof SoftError && err.code === ERROR_CODES.PIN_LIMIT_EXCEEDED) {
      addMemoryEntry(save, target, text, { pin: false, config, lang });
    } else {
      throw err;
    }
  }
}

function requireStewardPresent(save, worldData) {
  const sect = findSectByRoom(save.player.room_id);
  if (!sect) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "There is no sect outer steward in this location.",
      "Visit a sect stronghold (huashan, liu_manor, songshan, shaolin, heimuya, wudang, junshan, wuduling, beiyue_hengshan, taishan, qingcheng) to speak with its outer steward."
    );
  }
  const stewardState = save.world.npcs?.[sect.steward_npc];
  if (!stewardState || !stewardState.alive || stewardState.room_id !== save.player.room_id) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Outer steward '${sect.steward_npc}' is not currently present here.`
    );
  }
  const stewardTpl = worldData.npcsById[sect.steward_npc];
  return { sect, stewardState, stewardTpl };
}

export function handleSect({ args, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot handle sect affairs while in combat.",
      "Finish or flee combat first."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const dayIndex = Math.floor((save.world.time?.total_ke ?? 0) / KE_PER_DAY);
  const sectState = ensureSectData(save, dayIndex);
  const sub = args[0] || "info";
  const events = [];
  let data = {};
  let mutated = false;

  if (sub === "info") {
    const targetId = args[1] || findSectByRoom(save.player.room_id)?.id || sectState.sect_id;
    const sect = targetId ? SECTS[targetId] : null;
    data = {
      subcommand: "info",
      player_sect_state: { ...sectState },
      sect_affinity: { ...save.world.sect_affinity },
      available_sects: Object.values(SECTS).map((s) => ({
        id: s.id,
        name: s.name[lang] ?? s.name.zh,
        room_id: s.room_id,
        steward_npc: s.steward_npc,
        affinity: save.world.sect_affinity[s.id] ?? 0,
      })),
      ...(sect
        ? {
            sect_detail: {
              id: sect.id,
              name: sect.name[lang] ?? sect.name.zh,
              steward_npc: sect.steward_npc,
              org_structure: sect.org_structure?.[lang] ?? sect.org_structure?.zh ?? "",
              join_requirements: sect.join_requirements,
              leave_affinity_cost: sect.leave_affinity_cost,
              low_skills: sect.low_skills.map((ls) => ({
                skill_id: ls.skill_id,
                skill_name: worldData.skillsById[ls.skill_id]?.name?.[lang] ?? ls.skill_id,
                slot: worldData.skillsById[ls.skill_id]?.slot ?? null,
                tier: worldData.skillsById[ls.skill_id]?.tier ?? 2,
                contribution_cost: ls.contribution_cost,
              })),
              chores: sect.chores.map((c) => ({
                id: c.id,
                name: c.name[lang] ?? c.name.zh,
                contribution: c.contribution,
                exp: c.exp,
                jingli_cost: c.jingli_cost,
              })),
              high_npcs: sect.high_npcs,
            },
          }
        : {}),
    };
  } else if (sub === "join") {
    const { sect } = requireStewardPresent(save, worldData);
    if (sectState.locked) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You are already a sworn inner disciple of '${sectState.sect_id}' and can never leave or join another sect.`
      );
    }
    if (sectState.rank !== "none") {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You are already an outer disciple of '${sectState.sect_id}'. Leave your current sect first (sect leave).`
      );
    }
    const immortal = isShushanImmortal(save.player);
    const req = sect.join_requirements;
    const curAff = save.world.sect_affinity[sect.id] ?? 0;
    const missing = [];
    if (curAff < req.min_sect_affinity) missing.push(`sect_affinity >= ${req.min_sect_affinity} (have ${curAff})`);
    if ((save.player.exp ?? 0) < req.min_exp) missing.push(`exp >= ${req.min_exp} (have ${save.player.exp ?? 0})`);
    if (!immortal && (save.player.attrs?.int ?? 0) < req.min_int) missing.push(`int >= ${req.min_int} (have ${save.player.attrs?.int ?? 0})`);
    if ((save.player.potential ?? 0) < req.min_potential) missing.push(`potential >= ${req.min_potential} (have ${save.player.potential ?? 0})`);

    if (missing.length > 0) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `Cannot join ${sect.name[lang] ?? sect.name.zh}: unmet requirements -> ${missing.join("; ")}.`,
        "Build sect affinity, exp, int, or potential, or win favor with a high-tier sect elder."
      );
    }

    sectState.sect_id = sect.id;
    sectState.rank = "outer";
    sectState.locked = false;
    sectState.master_npc = null;
    sectState.contribution = 0;
    save.player.sect = sect.name[lang] ?? sect.name.zh;
    save.player.faction_title = lang === "en" ? `${sect.name.en} Outer Disciple` : `${sect.name.zh}外门弟子`;
    if (sect.branch_flag) save.world.flags[sect.branch_flag] = true;

    const note =
      lang === "en"
        ? `Joined ${sect.name.en} as an Outer Disciple.`
        : `经外门管事考校，正式拜入${sect.name.zh}成为外门弟子。`;
    addSectMemory(save, "player", note, { pin: true, config, lang });
    const tRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = { subcommand: "join", sect_id: sect.id, sect_name: sect.name[lang] ?? sect.name.zh, rank: "outer", locked: false };
  } else if (sub === "chore") {
    const { sect } = requireStewardPresent(save, worldData);
    if (sectState.sect_id !== sect.id || sectState.rank === "none") {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You must be a member of ${sect.name[lang] ?? sect.name.zh} to perform sect chores.`
      );
    }
    if (sectState.daily_chores >= SECT_DAILY_CHORE_CAP) {
      throw new SoftError(
        ERROR_CODES.QUEST_LIMIT_REACHED,
        `Daily sect chore limit (${SECT_DAILY_CHORE_CAP}) reached.`,
        "Return tomorrow to take on more sect duties."
      );
    }
    const choreId = args[1] || sect.chores[0].id;
    const chore = sect.chores.find((c) => c.id === choreId);
    if (!chore) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Unknown chore '${choreId}' for ${sect.id}.`,
        `Available chores: ${sect.chores.map((c) => c.id).join(", ")}`
      );
    }
    const immortal = isShushanImmortal(save.player);
    if (!immortal && save.player.stats.jingli < chore.jingli_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Not enough Jingli (${save.player.stats.jingli}/${chore.jingli_cost}) for chore '${chore.id}'.`,
        "Rest before taking on more chores."
      );
    }
    if (!immortal) save.player.stats.jingli -= chore.jingli_cost;
    sectState.contribution += chore.contribution;
    sectState.daily_chores += 1;
    save.player.exp += chore.exp;
    save.world.sect_affinity[sect.id] = (save.world.sect_affinity[sect.id] ?? 0) + 2;

    const tRes = advanceTime(save.world, save.player, chore.ke_cost, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = {
      subcommand: "chore",
      sect_id: sect.id,
      chore_id: chore.id,
      chore_name: chore.name[lang] ?? chore.name.zh,
      contribution_gained: chore.contribution,
      total_contribution: sectState.contribution,
      exp_gained: chore.exp,
      sect_affinity_gained: 2,
      sect_affinity: save.world.sect_affinity[sect.id],
      daily_chores_used: sectState.daily_chores,
      daily_chores_cap: SECT_DAILY_CHORE_CAP,
    };
  } else if (sub === "coach") {
    const { sect, stewardTpl } = requireStewardPresent(save, worldData);
    if (sectState.sect_id !== sect.id || sectState.rank === "none") {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `Only members of ${sect.name[lang] ?? sect.name.zh} may receive martial coaching from the outer steward.`
      );
    }
    if (sectState.daily_coach >= SECT_DAILY_COACH_CAP) {
      throw new SoftError(
        ERROR_CODES.QUEST_LIMIT_REACHED,
        `Daily steward coaching limit (${SECT_DAILY_COACH_CAP}) reached.`,
        "Return tomorrow for more guidance."
      );
    }
    const c = sect.coach_rewards;
    const immortal = isShushanImmortal(save.player);
    if (!immortal && save.player.stats.jingli < c.jingli_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Not enough Jingli (${save.player.stats.jingli}/${c.jingli_cost}) for martial coaching.`
      );
    }
    if (!immortal) save.player.stats.jingli -= c.jingli_cost;
    sectState.daily_coach += 1;
    save.player.exp += c.exp;
    save.player.potential += c.potential;

    const tRes = advanceTime(save.world, save.player, c.ke_cost, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = {
      subcommand: "coach",
      sect_id: sect.id,
      steward_name: stewardTpl?.name?.[lang] ?? sect.steward_npc,
      exp_gained: c.exp,
      potential_gained: c.potential,
      daily_coach_used: sectState.daily_coach,
      daily_coach_cap: SECT_DAILY_COACH_CAP,
    };
  } else if (sub === "learn") {
    const { sect, stewardTpl } = requireStewardPresent(save, worldData);
    if (sectState.sect_id !== sect.id || sectState.rank === "none") {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You must belong to ${sect.name[lang] ?? sect.name.zh} to learn its outer-sect martial arts.`
      );
    }
    const targetSkillId = args[1] || sect.low_skills[0]?.skill_id;
    const entry = sect.low_skills.find((ls) => ls.skill_id === targetSkillId);
    if (!entry) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Skill '${targetSkillId}' is not offered by ${sect.id}'s outer steward.`,
        `Available outer skills: ${sect.low_skills.map((s) => `${s.skill_id} (${s.contribution_cost} contrib)`).join(", ")}`
      );
    }
    if (save.player.skills[entry.skill_id]) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `You have already learned '${entry.skill_id}'.`
      );
    }
    if (sectState.contribution < entry.contribution_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Insufficient sect contribution for '${entry.skill_id}': need ${entry.contribution_cost}, have ${sectState.contribution}.`,
        "Complete sect chores (sect chore) to earn more contribution."
      );
    }
    sectState.contribution -= entry.contribution_cost;
    save.player.skills[entry.skill_id] = { level: 1, progress: 0 };
    const skillName = worldData.skillsById[entry.skill_id]?.name?.[lang] ?? entry.skill_id;
    const note =
      lang === "en"
        ? `Exchanged ${entry.contribution_cost} contribution to learn ${skillName} from ${stewardTpl?.name?.en ?? sect.steward_npc}.`
        : `以 ${entry.contribution_cost} 点门派贡献向外门管事习得${skillName}。`;
    addMemoryEntry(save, "player", note, { pin: false, config, lang });
    const tRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = {
      subcommand: "learn",
      sect_id: sect.id,
      skill_id: entry.skill_id,
      skill_name: skillName,
      contribution_spent: entry.contribution_cost,
      remaining_contribution: sectState.contribution,
    };
  } else if (sub === "leave") {
    const { sect } = requireStewardPresent(save, worldData);
    if (sectState.sect_id !== sect.id || sectState.rank === "none") {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You are not currently a member of ${sect.name[lang] ?? sect.name.zh}.`
      );
    }
    if (sectState.rank === "inner" || sectState.locked) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        "Once you become a sworn inner disciple under a high-tier master, you can NEVER leave your sect.",
        "Only outer disciples may depart via the outer steward."
      );
    }
    const cost = sect.leave_affinity_cost;
    save.world.sect_affinity[sect.id] = (save.world.sect_affinity[sect.id] ?? 0) - cost;
    sectState.sect_id = null;
    sectState.rank = "none";
    sectState.locked = false;
    sectState.master_npc = null;
    sectState.contribution = 0;
    save.player.sect = isShushanImmortal(save.player) ? (lang === "en" ? "Shushan Emei" : "蜀山峨嵋") : null;
    save.player.faction_title = null;

    const note =
      lang === "en"
        ? `Left ${sect.name.en} as an outer disciple (sect affinity -${cost}).`
        : `向外门管事告退，脱离${sect.name.zh}外门（门派好感 -${cost}）。`;
    addSectMemory(save, "player", note, { pin: true, config, lang });
    const tRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = {
      subcommand: "leave",
      left_sect: sect.id,
      affinity_cost: cost,
      remaining_sect_affinity: save.world.sect_affinity[sect.id],
    };
  } else if (sub === "apprentice") {
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing npc_id for 'sect apprentice'.", "Use: sect apprentice <npc_id>");
    }
    const npcState = save.world.npcs?.[npcId];
    const npcTpl = worldData.npcsById?.[npcId];
    if (!npcState || !npcTpl || !npcState.alive || npcState.room_id !== save.player.room_id || !isNpcVisible(npcTpl, save)) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${npcId}' is not present here.`);
    }
    if (!isFormalSectHighNpc(npcTpl)) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `NPC '${npcId}' is not a high-tier sect master able to accept inner disciples.`
      );
    }
    const targetSect = SECTS[npcTpl.sect_id];
    const aff = npcState.affinity ?? 0;
    if (aff < SECT_INNER_AFFINITY_MIN) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `Requires affinity >= ${SECT_INNER_AFFINITY_MIN} with '${npcId}' to apprentice as an inner disciple (have ${aff}).`
      );
    }
    if (sectState.locked && sectState.sect_id !== targetSect.id) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `You are already a sworn inner disciple of '${sectState.sect_id}' and cannot switch sects.`
      );
    }
    if (sectState.rank === "outer" && sectState.sect_id !== targetSect.id) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You are currently an outer disciple of '${sectState.sect_id}'. Leave your outer sect first (sect leave) before apprenticing under '${npcId}'.`
      );
    }

    const pathway = sectState.rank === "none" ? "direct_inner_entry" : "outer_to_inner_promotion";
    sectState.sect_id = targetSect.id;
    sectState.rank = "inner";
    sectState.locked = true;
    sectState.master_npc = npcId;
    npcState.inner_disciple = true;
    npcState.relation = "master_inner";
    if (!Array.isArray(save.player.inner_masters)) save.player.inner_masters = [];
    if (!save.player.inner_masters.includes(npcId)) save.player.inner_masters.push(npcId);

    save.player.sect = targetSect.name[lang] ?? targetSect.name.zh;
    save.player.faction_title = lang === "en" ? `${targetSect.name.en} Inner Disciple` : `${targetSect.name.zh}内门弟子`;
    if (targetSect.branch_flag) save.world.flags[targetSect.branch_flag] = true;

    const masterName = npcTpl.name[lang] ?? npcTpl.name.zh;
    const note =
      lang === "en"
        ? `Swore inner apprenticeship to ${masterName} (${targetSect.name.en}); sect allegiance is now permanent.`
        : `行拜师大礼，拜${masterName}为师成为${targetSect.name.zh}内门弟子（终身不可退门）。`;
    addSectMemory(save, "player", note, { pin: true, config, lang });
    addSectMemory(save, `npc:${npcId}`, note, { pin: true, config, lang });
    const tRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = {
      subcommand: "apprentice",
      pathway,
      sect_id: targetSect.id,
      sect_name: targetSect.name[lang] ?? targetSect.name.zh,
      master_npc: npcId,
      master_name: masterName,
      rank: "inner",
      locked: true,
      teaches_skills: npcTpl.teaches_skills || [],
    };
  } else if (sub === "consult-secret") {
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing npc_id for 'sect consult-secret'.",
        "Use: sect consult-secret <npc_id>"
      );
    }
    const npcState = save.world.npcs?.[npcId];
    const npcTpl = worldData.npcsById?.[npcId];
    if (!npcState || !npcTpl || !npcState.alive || npcState.room_id !== save.player.room_id || !isNpcVisible(npcTpl, save)) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${npcId}' is not present here.`);
    }
    const secretList = Array.isArray(npcTpl.secret_skills) ? npcTpl.secret_skills : [];
    if (secretList.length === 0) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `NPC '${npcId}' has no secret martial arts to impart.`
      );
    }
    if (npcState.secret_granted) {
      throw new SoftError(
        ERROR_CODES.QUEST_LIMIT_REACHED,
        `You have already used your one and only opportunity to request a secret art from '${npcId}'.`
      );
    }
    const aff = npcState.affinity ?? 0;
    if (aff < SECT_SECRET_AFFINITY_MIN) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `Requires affinity >= ${SECT_SECRET_AFFINITY_MIN} with '${npcId}' to request a secret art (have ${aff}).`
      );
    }
    const unlearned = secretList.filter((sid) => !save.player.skills[sid]);
    if (unlearned.length === 0) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `You have already mastered every secret art held by '${npcId}'.`
      );
    }
    const chosenId = unlearned[rng.int(0, unlearned.length - 1, "consult_secret")];
    save.player.skills[chosenId] = { level: 1, progress: 0 };
    npcState.secret_granted = true;

    const masterName = npcTpl.name[lang] ?? npcTpl.name.zh;
    const skillName = worldData.skillsById[chosenId]?.name?.[lang] ?? chosenId;
    const note =
      lang === "en"
        ? `Received a one-time random secret art transmission from ${masterName}: ${skillName}.`
        : `凭深厚情谊向${masterName}请教绝学，获其破例传授「${skillName}」（此生唯一一次机缘已用尽）。`;
    addSectMemory(save, "player", note, { pin: true, config, lang });
    addSectMemory(save, `npc:${npcId}`, note, { pin: true, config, lang });
    const tRes = advanceTime(save.world, save.player, 2, { inCombat: false, worldData });
    events.push(...tRes.events);
    mutated = true;
    data = {
      subcommand: "consult-secret",
      npc_id: npcId,
      npc_name: masterName,
      granted_skill_id: chosenId,
      granted_skill_name: skillName,
      pool_size: secretList.length,
      secret_granted_permanently_used: true,
    };
  } else if (sub === "mission") {
    const action = (args[1] || "list").trim().toLowerCase();
    const playerSectId = save.player.sect;
    const playerSect = playerSectId ? SECTS[playerSectId] : null;
    const mState = ensureSectMissionState(save);

    if (action === "list") {
      if (!playerSect) {
        throw new SoftError(
          ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
          "You have not joined a sect yet.",
          "Join a sect first via 'sect join' at a sect headquarters."
        );
      }
      const gate = checkOuterSkillMasteryGate(save, playerSect, worldData, lang);
      const board = generateSectMissions(save, playerSect, lang);
      data = {
        subcommand: "mission_list",
        in_sect_hq: save.player.room_id === playerSect.room_id,
        gate,
        board,
        active_mission: mState.active,
        completed_count: mState.completed_count,
      };
    } else if (action === "accept") {
      if (!playerSect) {
        throw new SoftError(
          ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
          "You must join a sect before taking sect Jianghu trials.",
          "Join a sect first via 'sect join'."
        );
      }
      if (save.player.room_id !== playerSect.room_id) {
        throw new SoftError(
          ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
          `You must be at ${playerSect.name[lang] ?? playerSect.name.zh} (${playerSect.room_id}) to accept sect Jianghu trials.`,
          `Return to ${playerSect.room_id} and run: sect mission accept <mission_id>`
        );
      }
      const missionId = String(args[2] || "").trim();
      if (!missionId) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          "Missing mission_id for sect mission accept.",
          "Use: sect mission accept <mission_id>"
        );
      }
      const res = acceptSectMission(save, playerSect, missionId, worldData, lang);
      mutated = true;
      data = {
        subcommand: "mission_accept",
        ...res,
      };
    } else if (action === "complete") {
      const room = worldData.roomsById?.[save.player.room_id];
      const res = completeSectMission(save, room, rng, worldData, lang);
      mutated = true;
      data = {
        subcommand: "mission_complete",
        ...res,
      };
    } else if (action === "abandon") {
      const res = abandonSectMission(save);
      mutated = true;
      data = {
        subcommand: "mission_abandon",
        ...res,
      };
    } else {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid sect mission action '${action}'.`,
        "Use: sect mission <list|accept|complete|abandon> [mission_id]"
      );
    }
  } else {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Unknown sect subcommand '${sub}'.`,
      "Use: sect <info|join|chore|coach|learn|leave|apprentice|consult-secret|mission>"
    );
  }

  let worldEnding = null;
  if (mutated) {
    const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
    if (storySync.progressed.length > 0) {
      data.world_events = storySync.progressed;
    }
    if (storySync.world_ending) {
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
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(
      activeSlot,
      save,
      storySync.changed || worldEnding ? ["meta", "player", "world", "memories", "story_db"] : ["meta", "player", "world", "memories"]
    );
  }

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
