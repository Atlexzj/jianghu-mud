function syncCompanionsToRoom(save, roomId) {
  for (const npcState of Object.values(save.world.npcs || {})) {
    if (npcState.alive && npcState.is_companion) {
      npcState.room_id = roomId;
    }
  }
}

import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import {
  calcEffectiveLevel,
  calcMaxNeiliCap,
  calcMaxSkillLevel,
  calcPracticeCost,
} from "../formulas.js";
import { findInvItem, hasInvItem } from "../inventory.js";
import { writeMapSvg } from "../map.js";
import { isNpcVisible, isRoomUnlocked, isRoomVisible } from "../secrets.js";
import { getBoardSummaryForRoom, handleBoardRoomSearch, onEscortArriveCity } from "../boards.js";
import { clearActiveEncounter } from "../encounter_d21.js";
import { markSectMissionCityArrival } from "../sect_missions.js";
import { withDynamicWorldData } from "../data.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  formatShushanIdentity,
  getNumericAttr,
  getShushanItemTemplate,
  isShushanImmortal,
  revealImmortalToRoomNpcs,
  SHUSHAN_ATTR_DISPLAY,
  SHUSHAN_FOOD_DISPLAY,
  SHUSHAN_IMMUNITIES,
} from "../shushan.js";
import { persistSave } from "../storage.js";
import { evaluateMortalLifespan, getPlayerAge, syncWorldStoryOnTimeAdvance } from "../story_db.js";
import { advanceTime } from "../time.js";

const VALID_DIRS = new Set(["north", "south", "east", "west"]);

function lookupItemTemplate(worldData, itemId, save = null) {
  return (
    worldData.itemsById[itemId] ??
    getShushanItemTemplate(itemId) ??
    save?.story_db?.custom_items?.[itemId] ??
    null
  );
}

function serializeRoomData(room, save, worldData, lang) {
  const npcs = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (npcState.alive && npcState.room_id === room.id) {
      const tpl = worldData.npcsById[npcId];
      if (tpl && isNpcVisible(tpl, save)) {
        npcs.push({
          id: npcId,
          name: tpl.name[lang] ?? tpl.name.zh,
          allowed_modes: tpl.allowed_modes,
          merchant_items: tpl.merchant_items,
        });
      }
    }
  }
  const items = (save.world.ground_items?.[room.id] || []).map((itemId) => {
    const tpl = lookupItemTemplate(worldData, itemId, save);
    return {
      id: itemId,
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : itemId,
    };
  });
  const hasFetchQuest = (save.world.quests?.active || []).some((q) => q.id === "fetch_water");
  if (
    room.id === "well" &&
    hasFetchQuest &&
    !hasInvItem(save.player, "water_bucket") &&
    !items.some((item) => item.id === "water_bucket")
  ) {
    const tpl = worldData.itemsById.water_bucket;
    items.push({
      id: "water_bucket",
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : "water_bucket",
      action_hint: "take water_bucket",
    });
  }

  const isCrisisBrewing = Boolean(
    room.crisis_node && save.story_db?.nodes?.[room.crisis_node]?.status === "brewing"
  );
  const isUnlockedVariant = Boolean(room.unlocked_flag && save.world?.flags?.[room.unlocked_flag]);
  const roomDescObj =
    isCrisisBrewing && room.crisis_desc
      ? room.crisis_desc
      : isUnlockedVariant && room.unlocked_desc
        ? room.unlocked_desc
        : room.desc;
  const roomEnvObj =
    isCrisisBrewing && room.crisis_env_hints
      ? room.crisis_env_hints
      : isUnlockedVariant && room.unlocked_env_hints
        ? room.unlocked_env_hints
        : room.env_hints;

  return {
    type: "room",
    id: room.id,
    name: room.name[lang] ?? room.name.zh,
    desc: roomDescObj[lang] ?? roomDescObj.zh,
    exits: Object.entries(room.exits)
      .filter(([, destId]) => isRoomVisible(worldData.roomsById[destId], save))
      .map(([dir, destId]) => {
        const dest = worldData.roomsById[destId];
        return {
          dir,
          room_id: destId,
          room_name: dest ? (dest.name[lang] ?? dest.name.zh) : destId,
        };
      }),
    env_hints: roomEnvObj?.[lang] ?? roomEnvObj?.zh ?? [],
    capabilities: {
      can_rest: room.can_rest,
      rest_cost: room.rest_cost,
      can_train: room.can_train,
      can_refill: room.can_refill,
    },
    npcs,
    items,
    ...(room.facility_type ? { facility_type: room.facility_type, notice_board: getBoardSummaryForRoom(save, room, lang) } : {}),
  };
}

function handleRoomSearch({ save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot spend a full shichen searching while in combat.",
      "Finish or flee combat first."
    );
  }
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  const room = worldData.roomsById[player.room_id];
  const immortal = isShushanImmortal(player);

  if (!immortal) {
    player.stats.food = Math.max(0, player.stats.food - 2);
  }
  player.stats.jingli = Math.max(0, player.stats.jingli - 4);

  const timeRes = advanceTime(save.world, player, 8, { inCombat: false, worldData });
  const events = [...timeRes.events];
  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  const lifeRes = evaluateMortalLifespan(save, { rng, lang });
  let worldEnding = null;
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
  } else if (storySync.world_ending) {
    worldEnding = storySync.world_ending;
    events.push({
      type: EVENT_TYPES.DEMO_CLEARED,
      world_ending: true,
      ending_id: worldEnding.id,
      ending_name: worldEnding.name,
      detail: worldEnding.summary,
    });
  }

  let discovered = null;
  if (room.id === "siguo_cliff" && !save.world.flags?.siguo_cave_found) {
    save.world.flags.siguo_cave_found = true;
    discovered = {
      flag: "siguo_cave_found",
      unlocked_room: "huashan_cave",
      revealed_npc: "feng_qingyang",
      narrative:
        lang === "en"
          ? "After a full shichen of quiet, meticulous searching along the bare cliff wall, you notice a faint draft behind loose rock and pry open a hidden cavern entrance—just as a white-bearded hermit swordsman steps out from the shadows."
          : "你在思过崖静心细探整整一个时辰，忽觉石壁缝隙间有微风渗出，拨开松动岩块后竟现出一座幽深秘洞！正惊愕间，崖畔寒风里悄然现出一位白须飘然的隐世老者。",
    };
  }

  let boardSearch = null;
  if (!discovered) {
    boardSearch = handleBoardRoomSearch(save, room, lang);
    if (boardSearch && boardSearch.found_cargo) {
      discovered = boardSearch;
    }
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(
    activeSlot,
    save,
    worldEnding || storySync.changed || boardSearch?.found_cargo
      ? ["meta", "player", "world", "story_db"]
      : ["meta", "player", "world"]
  );
  writeMapSvg(worldData, player.explored_rooms, player.room_id, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data: {
      action: "search",
      room_id: room.id,
      room_name: room.name[lang] ?? room.name.zh,
      ke_elapsed: 8,
      shichen_elapsed: 1,
      found_secret: Boolean(discovered),
      ...(discovered
        ? { discovery: discovered }
        : {
            note:
              boardSearch?.narrative ||
              (lang === "en"
                ? "You spent a full shichen quietly inspecting every corner here, but noticed nothing unusual."
                : "你静心细探了一个时辰，将四周景致端详了一遍，并未发现异常隐秘。"),
          }),
      ...(storySync.progressed.length > 0 ? { world_events: storySync.progressed } : {}),
      ...(worldEnding ? { game_ended: true, world_ending: worldEnding } : {}),
    },
    gmHint: maybeGmHint(player, config, {
      force: Boolean(worldEnding),
      lang,
      ended: Boolean(worldEnding),
    }),
  });
}

export function handleLook({ args, flags = {}, save, worldData, config, rng, activeSlot }) {
  if (flags.search) {
    return handleRoomSearch({ save, worldData, config, rng, activeSlot });
  }
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[save.player.room_id];
  const targetId = args[0];

  let data;
  if (!targetId || targetId === room.id) {
    data = serializeRoomData(room, save, worldData, lang);
  } else {
    const npcState = save.world.npcs?.[targetId];
    const targetNpcTpl = worldData.npcsById[targetId];
    if (npcState && targetNpcTpl && npcState.alive && npcState.room_id === room.id && isNpcVisible(targetNpcTpl, save)) {
      const tpl = targetNpcTpl;
      data = {
        type: "npc",
        id: targetId,
        name: tpl.name[lang] ?? tpl.name.zh,
        voice: tpl.voice[lang] ?? tpl.voice.zh,
        allowed_modes: tpl.allowed_modes,
        hp: npcState.hp,
        hp_max: npcState.hp_max,
        neili: npcState.neili,
        neili_max: npcState.neili_max,
        affinity: npcState.affinity,
        merchant_items: tpl.merchant_items,
        ...(Array.isArray(npcState.learned_skills) && npcState.learned_skills.length > 0
          ? { learned_skills: npcState.learned_skills }
          : {}),
        ...(Array.isArray(npcState.personal_treasures) && npcState.personal_treasures.length > 0
          ? { personal_treasures: npcState.personal_treasures }
          : {}),
      };
    } else {
      const onGround = (save.world.ground_items?.[room.id] || []).includes(targetId);
      const isVirtualWellBucket =
        targetId === "water_bucket" &&
        room.id === "well" &&
        (save.world.quests?.active || []).some((q) => q.id === "fetch_water") &&
        !hasInvItem(save.player, "water_bucket");
      const invItem = findInvItem(save.player, targetId);
      if (onGround || isVirtualWellBucket || invItem) {
        const tpl = lookupItemTemplate(worldData, targetId, save);
        data = {
          type: "item",
          id: targetId,
          name: tpl ? (tpl.name?.[lang] ?? tpl.name?.zh ?? targetId) : targetId,
          desc: tpl ? (tpl.desc?.[lang] ?? tpl.desc?.zh ?? "") : "",
          item_type: tpl?.type ?? "misc",
          qty: invItem ? invItem.qty : 1,
          charges: invItem?.charges ?? null,
          undroppable: Boolean(tpl?.undroppable || invItem?.undroppable),
        };
      } else {
        throw new SoftError(
          ERROR_CODES.ENTITY_NOT_FOUND,
          `Target '${targetId}' is not in the current room or your bag.`,
          "Run: look"
        );
      }
    }
  }

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data,
  });
}

function handleSwordFlight({ targetRoomId, save, worldData, config, activeSlot }) {
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";

  if (!isShushanImmortal(player)) {
    throw new SoftError(
      ERROR_CODES.SKILL_REQUIREMENT_UNMET,
      "Only a Shushan Sword Immortal can perform Sword Flight (御剑飞行).",
      "Use normal movement: go <north|south|east|west>"
    );
  }

  if (!targetRoomId || !worldData.roomsById[targetRoomId]) {
    const validIds = worldData.rooms.map((r) => r.id).join(", ");
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Unknown destination room '${targetRoomId ?? "(none)"}' for Sword Flight.`,
      `Use: go fly <room_id> (rooms: ${validIds})`
    );
  }

  const targetRoom = worldData.roomsById[targetRoomId];
  if (targetRoom.region && targetRoom.region !== "qingshui" && !save.world.flags?.boss_defeated) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "Cannot leave Qingshui Town before defeating the Ruined Temple killer (bandit_boss).",
      "Defeat One-Eyed Saber Bandit at Ruined Temple (temple) first."
    );
  }
  if (!isRoomUnlocked(targetRoom, save)) {
    const flagHints = {
      palace_unlocked: "Defeat Dongfang Bubai at Black Wood Cliff (heimuya_garden) to obtain the Imperial Inner Sanctum Token.",
      siguo_cave_found: "You have not discovered any hidden cave here yet.",
      xiangyang_lane_unlocked: "You have not learned of any secret address in Fuzhou yet.",
      meizhuang_cleared: "The submerged dungeon beneath Plum Manor is sealed; defeat Huangzhonggong at Plum Manor (meizhuang) or unlock the passage first.",
    };
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `Destination '${targetRoomId}' is not yet discovered or unlocked (${targetRoom.requires_flag}).`,
      flagHints[targetRoom.requires_flag] || "Unlock the prerequisite story clue first."
    );
  }

  const oldRoomId = player.room_id;
  if (targetRoomId === oldRoomId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `You are already at '${targetRoomId}'.`,
      "Specify a different destination room."
    );
  }

  const neiliCost = 5;
  if (player.stats.neili < neiliCost) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      `Sword Flight requires ${neiliCost} Neili (you have ${player.stats.neili}).`,
      "Meditate or rest to restore Neili."
    );
  }

  const events = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (npcState.tactical_debuff && npcState.tactical_debuff.room_id === oldRoomId) {
      npcState.tactical_debuff = null;
      events.push({
        type: EVENT_TYPES.DEBUFF_EXPIRED,
        detail: `You left the area; pre-combat advantage against ${npcId} has expired.`,
        npc_id: npcId,
      });
    }
  }

  player.stats.neili -= neiliCost;
  const revealedNpcs = Array.from(
    new Set([
      ...revealImmortalToRoomNpcs(save, oldRoomId),
      ...revealImmortalToRoomNpcs(save, targetRoomId),
    ])
  );
  player.room_id = targetRoomId;
  clearActiveEncounter(save);
  syncCompanionsToRoom(save, targetRoomId);
  if (!player.explored_rooms.includes(targetRoomId)) {
    player.explored_rooms.push(targetRoomId);
  }

  const fromRoom = worldData.roomsById[oldRoomId];
  const toRoom = worldData.roomsById[targetRoomId];
  const escortArrival = onEscortArriveCity(save, toRoom, worldData, null, lang);
  events.push(...escortArrival.events);
  const sectArr = markSectMissionCityArrival(save, toRoom, lang);
  if (sectArr) events.push(sectArr);
  const nextWorldData = withDynamicWorldData(worldData, save);

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);
  writeMapSvg(nextWorldData, player.explored_rooms, player.room_id, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, nextWorldData),
    context: buildContext(save, nextWorldData),
    events,
    data: {
      mode: "sword_flight",
      from_room: oldRoomId,
      from_room_name: fromRoom ? (fromRoom.name[lang] ?? fromRoom.name.zh) : oldRoomId,
      to_room: targetRoomId,
      to_room_name: toRoom ? (toRoom.name[lang] ?? toRoom.name.zh) : targetRoomId,
      neili_cost: neiliCost,
      ke_elapsed: 0,
      ...(revealedNpcs.length > 0 ? { revealed_npcs: revealedNpcs } : {}),
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}


const TRAVEL_MODES = new Set(["walk", "carriage", "horse", "boat"]);

function calcTravelDistance(fromRoom, toRoom) {
  if (!fromRoom || !toRoom) return 1;
  if (fromRoom.region && toRoom.region && fromRoom.region === toRoom.region) return 1;
  const fx = fromRoom.world_coord?.x ?? 2;
  const fy = fromRoom.world_coord?.y ?? 2;
  const tx = toRoom.world_coord?.x ?? 2;
  const ty = toRoom.world_coord?.y ?? 2;
  return Math.max(1, Math.abs(fx - tx) + Math.abs(fy - ty));
}

function getTravelQuote(dist, mode) {
  if (mode === "walk") {
    return { mode, silver: 0, ke: dist * 16, food: dist * 10, jingli: dist * 8 };
  }
  if (mode === "horse") {
    return { mode, silver: 0, ke: dist * 4, food: dist * 4, jingli: dist * 4 };
  }
  if (mode === "boat") {
    return { mode, silver: dist * 4, ke: dist * 6, food: dist * 3, jingli: dist * 1 };
  }
  return { mode: "carriage", silver: dist * 5, ke: dist * 8, food: dist * 4, jingli: dist * 3 };
}

function handleWorldTravel({ targetRoomId, modeArg, save, worldData, config, rng, activeSlot }) {
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const immortal = isShushanImmortal(player);
  const fromRoom = worldData.roomsById[player.room_id];
  const bossDefeated = Boolean(save.world.flags?.boss_defeated);

  // List available destinations when omitted
  if (!targetRoomId) {
    const hubs = worldData.rooms.filter((r) => r.is_hub && r.id !== player.room_id);
    const hasHorse = hasInvItem(player, "swift_horse");
    const routes = hubs.map((r) => {
      const dist = calcTravelDistance(fromRoom, r);
      const lockedByBoss = r.region !== "qingshui" && !bossDefeated;
      const lockedByFlag = Boolean(r.requires_flag && !save.world.flags?.[r.requires_flag]);
      return {
        room_id: r.id,
        name: r.name[lang] ?? r.name.zh,
        region: r.region_name?.[lang] ?? r.region,
        distance: dist,
        locked: lockedByBoss || lockedByFlag,
        lock_reason: lockedByBoss
          ? "Requires defeating Ruined Temple killer (bandit_boss)"
          : lockedByFlag
            ? `Requires ${r.requires_flag}`
            : null,
        quotes: {
          walk: getTravelQuote(dist, "walk"),
          carriage: getTravelQuote(dist, "carriage"),
          horse: hasHorse ? getTravelQuote(dist, "horse") : "requires swift_horse",
          boat: fromRoom?.has_port && r.has_port ? getTravelQuote(dist, "boat") : "no direct port",
        },
      };
    });
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        action: "travel_list",
        qingshui_unlocked: bossDefeated,
        has_horse: hasHorse,
        from_has_port: Boolean(fromRoom?.has_port),
        routes,
      },
      gmHint: maybeGmHint(player, config, { lang }),
    });
  }

  const toRoom = worldData.roomsById[targetRoomId];
  if (!toRoom) {
    const validIds = worldData.rooms.filter((r) => r.is_hub).map((r) => r.id).join(", ");
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Unknown destination '${targetRoomId}'.`,
      `Use: go travel <room_id> [--by <walk|carriage|horse|boat>] (hubs: ${validIds})`
    );
  }
  if (targetRoomId === player.room_id) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `You are already at '${targetRoomId}'.`,
      "Choose a different destination."
    );
  }
  if (toRoom.region !== "qingshui" && !bossDefeated) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "Cannot leave Qingshui Town before defeating the Ruined Temple killer (bandit_boss).",
      "Defeat One-Eyed Saber Bandit at Ruined Temple (temple) first."
    );
  }
  if (toRoom.requires_flag && !save.world.flags?.[toRoom.requires_flag]) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `Destination '${targetRoomId}' is sealed until you uncover the Imperial Palace secret (${toRoom.requires_flag}).`,
      "Defeat Dongfang Bubai at Black Wood Cliff (heimuya) first."
    );
  }

  const mode = modeArg || (hasInvItem(player, "swift_horse") ? "horse" : "carriage");
  if (!TRAVEL_MODES.has(mode)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid travel mode '${mode}'.`,
      "Use: --by walk, --by carriage, --by horse, or --by boat."
    );
  }
  if (mode === "horse" && !hasInvItem(player, "swift_horse")) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      "You do not own a Swift Steed (swift_horse) for horseback travel.",
      "Buy swift_horse (30 silver) from the Post Station Master (postmaster) at Qingshui Post Road, or use --by carriage / --by walk."
    );
  }
  if (mode === "boat" && (!fromRoom?.has_port || !toRoom.has_port)) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "Boat travel requires both departure and destination to have a river/lake wharf (road, fuzhou, hengyang, luoyang, meizhuang, heimuya, junshan).",
      "Depart from a port location or use --by carriage / --by horse / --by walk."
    );
  }

  const dist = calcTravelDistance(fromRoom, toRoom);
  const quote = getTravelQuote(dist, mode);
  if (player.silver < quote.silver) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      `${mode} travel to '${targetRoomId}' costs ${quote.silver} silver (you have ${player.silver}).`,
      "Earn more silver or travel on foot with: --by walk"
    );
  }

  const oldRoomId = player.room_id;
  const events = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (npcState.tactical_debuff && npcState.tactical_debuff.room_id === oldRoomId) {
      npcState.tactical_debuff = null;
      events.push({
        type: EVENT_TYPES.DEBUFF_EXPIRED,
        detail: `You left the area; pre-combat advantage against ${npcId} has expired.`,
        npc_id: npcId,
      });
    }
  }

  player.silver -= quote.silver;
  if (!immortal) {
    player.stats.food = Math.max(0, player.stats.food - quote.food);
  }
  player.stats.jingli = Math.max(0, player.stats.jingli - quote.jingli);

  const timeRes = advanceTime(save.world, player, quote.ke, { inCombat: false, worldData });
  events.push(...timeRes.events);

  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });

  player.room_id = targetRoomId;
  clearActiveEncounter(save);
  syncCompanionsToRoom(save, targetRoomId);
  if (!player.explored_rooms.includes(targetRoomId)) {
    player.explored_rooms.push(targetRoomId);
  }

  const escortArrival = onEscortArriveCity(save, toRoom, worldData, rng, lang);
  events.push(...escortArrival.events);
  const sectArr = markSectMissionCityArrival(save, toRoom, lang);
  if (sectArr) events.push(sectArr);
  const nextWorldData = withDynamicWorldData(worldData, save);


  const lifeRes = evaluateMortalLifespan(save, { rng, lang });
  let worldEnding = null;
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
  } else if (storySync.world_ending) {
    worldEnding = storySync.world_ending;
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
  writeMapSvg(nextWorldData, player.explored_rooms, player.room_id, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, nextWorldData),
    context: buildContext(save, nextWorldData),
    events,
    data: {
      mode: `travel_${mode}`,
      ...(escortArrival.completed.length > 0 ? { board_escort_completed: escortArrival.completed } : {}),
      ...(escortArrival.ambushes.length > 0 ? { board_escort_ambush: escortArrival.ambushes } : {}),
      travel_by: mode,
      from_room: oldRoomId,
      from_room_name: fromRoom ? (fromRoom.name[lang] ?? fromRoom.name.zh) : oldRoomId,
      to_room: targetRoomId,
      to_room_name: toRoom.name[lang] ?? toRoom.name.zh,
      distance: dist,
      silver_spent: quote.silver,
      ke_elapsed: quote.ke,
      shichen_elapsed: Number((quote.ke / 8).toFixed(2)),
      ...(storySync.progressed.length > 0 ? { world_events: storySync.progressed } : {}),
      ...(worldEnding ? { game_ended: true, world_ending: worldEnding } : {}),
    },
    gmHint: maybeGmHint(player, config, {
      force: Boolean(worldEnding),
      lang,
      ended: Boolean(worldEnding),
    }),
  });
}

export function handleGo({ args, flags = {}, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot leave the room while in combat.",
      "Finish combat or use: fight <npc_id> --action flee"
    );
  }

  if (args[0] === "fly" || flags.fly !== undefined) {
    const targetRoomId = args[0] === "fly" ? args[1] : flags.fly;
    return handleSwordFlight({ targetRoomId, save, worldData, config, activeSlot });
  }
  if (args[0] === "travel") {
    const targetRoomId = args[1] ?? flags.to;
    const modeArg = flags.by ?? args[2];
    return handleWorldTravel({ targetRoomId, modeArg, save, worldData, config, rng, activeSlot });
  }
  if (args[0] === "leave" || args[0] === "out") {
    const curRoom = worldData.roomsById[save.player.room_id];
    if (!curRoom?.is_temp_scene || !curRoom.anchor_room_id) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "You are not inside a temporary roadside scene.",
        "Use go <north|south|east|west> or go travel <dest>."
      );
    }
    const anchorId = curRoom.anchor_room_id;
    save.player.room_id = anchorId;
    clearActiveEncounter(save);
    syncCompanionsToRoom(save, anchorId);
    if (!save.player.explored_rooms.includes(anchorId)) {
      save.player.explored_rooms.push(anchorId);
    }
    const lang = save.meta.lang === "en" ? "en" : "zh";
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "world"]);
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        action: "leave_temp_scene",
        from_room: curRoom.id,
        to_room: anchorId,
      },
      gmHint: maybeGmHint(save.player, config, { lang }),
    });
  }

  const dir = args[0];
  if (!dir || !VALID_DIRS.has(dir)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid direction: ${dir ?? "(none)"}`,
      isShushanImmortal(save.player)
        ? "Use: go <north|south|east|west> or go fly <room_id>"
        : "Use: go <north|south|east|west>"
    );
  }

  const oldRoomId = save.player.room_id;
  const oldRoom = worldData.roomsById[oldRoomId];
  const nextRoomId = oldRoom.exits[dir];
  const nextRoomObj = nextRoomId ? worldData.roomsById[nextRoomId] : null;
  if (!nextRoomId || !nextRoomObj || !isRoomUnlocked(nextRoomObj, save)) {
    const visibleExits = Object.entries(oldRoom.exits)
      .filter(([, destId]) => isRoomVisible(worldData.roomsById[destId], save))
      .map(([d]) => d);
    throw new SoftError(
      ERROR_CODES.NO_EXIT,
      `There is no visible path leading ${dir} from here.`,
      `Available exits: ${visibleExits.join(", ") || "none"}`
    );
  }

  const events = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (npcState.tactical_debuff && npcState.tactical_debuff.room_id === oldRoomId) {
      npcState.tactical_debuff = null;
      events.push({
        type: EVENT_TYPES.DEBUFF_EXPIRED,
        detail: `You left the area; pre-combat advantage against ${npcId} has expired.`,
        npc_id: npcId,
      });
    }
  }

  save.player.room_id = nextRoomId;
  clearActiveEncounter(save);
  syncCompanionsToRoom(save, nextRoomId);
  if (!save.player.explored_rooms.includes(nextRoomId)) {
    save.player.explored_rooms.push(nextRoomId);
  }
  if (!isShushanImmortal(save.player)) {
    save.player.stats.food = Math.max(0, save.player.stats.food - 1);
  }
  save.player.stats.jingli = Math.max(0, save.player.stats.jingli - 1);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const timeRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);

  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  let worldEnding = null;
  if (storySync.world_ending) {
    worldEnding = storySync.world_ending;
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
    storySync.changed || worldEnding ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]
  );

  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);

  const goData =
    storySync.progressed.length > 0 || worldEnding
      ? {
          ...(storySync.progressed.length > 0 ? { world_events: storySync.progressed } : {}),
          ...(worldEnding ? { game_ended: true, world_ending: worldEnding } : {}),
        }
      : undefined;

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    ...(goData ? { data: goData } : {}),
    gmHint: maybeGmHint(save.player, config, {
      force: Boolean(worldEnding),
      lang,
      ended: Boolean(worldEnding),
    }),
  });
}

export function handleStatus({ save, worldData, activeSlot }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  const immortal = isShushanImmortal(player);
  const maxSkillLevel = immortal ? 60 : calcMaxSkillLevel(player.exp);
  const maxNeiliCap = calcMaxNeiliCap(player, worldData);

  const intForCost = getNumericAttr(player, "int", 20);
  const skills = {};
  for (const [skillId, state] of Object.entries(player.skills || {})) {
    const tpl = worldData.skillsById[skillId];
    const nextLvl = state.level + 1;
    const skillMax = tpl?.max_level ?? 60;
    const difficulty = tpl?.difficulty ?? 1.0;
    skills[skillId] = {
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : skillId,
      category: tpl?.category ?? "basic",
      slot: tpl?.slot ?? null,
      tier: tpl?.tier ?? 1,
      power_bonus: tpl?.power_bonus ?? 0,
      difficulty,
      max_level: skillMax,
      level: state.level,
      progress: state.progress ?? 0,
      next_level_cost: state.level >= skillMax ? null : calcPracticeCost(nextLvl, intForCost, difficulty),
    };
  }

  const activeQuests = (save.world.quests?.active || []).map((q) => {
    const tpl = worldData.questsById[q.id];
    return {
      id: q.id,
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : q.id,
      recipient: q.recipient ?? null,
      spawn_room: q.spawn_room ?? null,
      action_room: q.action_room ?? null,
      item_id: tpl?.item_id ?? null,
      desc: tpl ? (tpl.desc?.[lang] ?? tpl.desc?.zh ?? "") : "",
    };
  });

  const statsView = {
    ...player.stats,
    food: immortal ? SHUSHAN_FOOD_DISPLAY : player.stats.food,
  };
  const attrsView = immortal
    ? {
        str: SHUSHAN_ATTR_DISPLAY,
        int: SHUSHAN_ATTR_DISPLAY,
        con: SHUSHAN_ATTR_DISPLAY,
        dex: SHUSHAN_ATTR_DISPLAY,
      }
    : { ...player.attrs };

  const age = getPlayerAge(save);
  const statusData = {
    name: player.name,
    age,
    ...(typeof age === "number" && age >= 70
      ? {
          lifespan_note:
            lang === "en"
              ? "Past age 70: monthly risk of natural passing; guaranteed by age 100."
              : "年逾古稀：每月有寿尽辞世之机，百岁必终。",
        }
      : {}),
    sect: player.sect ?? null,
    origin_tag: player.origin_tag ?? null,
    identity: formatShushanIdentity(player, lang),
    attrs: attrsView,
    stats: statsView,
    exp: player.exp,
    potential: player.potential,
    silver: player.silver,
    max_skill_level: maxSkillLevel,
    max_neili_cap: maxNeiliCap,
    equipped_weapon: player.equipped_weapon,
    jiali: player.jiali,
    jiali_bonus_max: player.jiali_bonus_max ?? 0,
    max_jiali: calcEffectiveLevel(player, "force", worldData) + (player.jiali_bonus_max ?? 0),
    enabled: { ...player.enabled },
    effective_levels: {
      force: calcEffectiveLevel(player, "force", worldData),
      sword: calcEffectiveLevel(player, "sword", worldData),
      dodge: calcEffectiveLevel(player, "dodge", worldData),
    },
    skills,
    active_quests: activeQuests,
  };

  if (immortal) {
    statusData.dao_shield = player.dao_shield ?? 0;
    statusData.immunities = [...SHUSHAN_IMMUNITIES];
  }

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: statusData,
  });
}

export function handleBag({ save, worldData, activeSlot }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const items = [];
  const questItems = [];

  for (const entry of save.player.inventory || []) {
    const tpl = lookupItemTemplate(worldData, entry.id) ?? save.story_db?.custom_items?.[entry.id] ?? null;
    const formatted = {
      id: entry.id,
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : entry.id,
      type: tpl?.type ?? "misc",
      qty: entry.qty,
      charges: entry.charges ?? null,
      undroppable: Boolean(tpl?.undroppable || entry.undroppable),
      ...(tpl?.type === "narrative_token" ? { desc: tpl.desc?.[lang] ?? tpl.desc?.zh ?? "" } : {}),
    };
    if (tpl?.is_quest_item) {
      questItems.push(formatted);
    } else {
      items.push(formatted);
    }
  }

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      silver: save.player.silver,
      equipped_weapon: save.player.equipped_weapon,
      items,
      quest_items: questItems,
    },
  });
}
