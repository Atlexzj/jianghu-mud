import { getAffinityTier } from "./formulas.js";
import { hasInvItem } from "./inventory.js";
import { renderAsciiMap } from "./map.js";
import { isNpcVisible, isRoomVisible } from "./secrets.js";
import { isShushanImmortal, SHUSHAN_FOOD_DISPLAY } from "./shushan.js";
import { buildStoryGraphSummary } from "./story_db.js";
import { formatVirtualTime } from "./time.js";

const TRACKED_STORY_BRANCHES = [
  "fuwei_saved",
  "liu_qu_saved",
  "yue_exposed",
  "meizhuang_cleared",
  "songshan_cleared",
  "palace_unlocked",
  "siguo_cave_found",
  "xiangyang_lane_unlocked",
  "lin_pingzhi_rescued",
  "huiyan_yilin_saved",
  "linghu_siguo_punished",
  "luzhu_qin_met",
  "ren_woxing_freed",
  "shaolin_siege_started",
  "shaolin_three_duels",
  "hengshan_abbot_entrust",
  "heimuya_assault",
  "joined_sunmoon",
  "joined_shaolin",
  "joined_songshan",
  "joined_huashan",
  "joined_hengshan",
  "joined_wudang",
  "joined_gaibang",
  "joined_wudu",
  "joined_beiyue_hengshan",
  "joined_taishan",
  "joined_qingcheng",
  "songshan_usurped",
  "wuyue_merged_player",
];

export function getGmHint(lang = "zh", immortal = false, ended = false) {
  if (ended) {
    return lang === "en"
      ? "World Ending triggered and game concluded! Summarize the Jianghu chronicle from world_ending.summary and world_ending.chronicle, freely write an epilogue (后日谈), and end this run without simulating further events."
      : "世界线结局已触发，本局正式完结！请结合 world_ending.summary 与 chronicle 完整总结江湖变迁，并自由发挥一段后日谈收束全篇，勿再继续推演后续事件。";
  }
  if (lang === "en") {
    const base =
      "Keep the single-line top HUD, no 1/2/3 menus, no internal ID leaks; improvise freely within Xiaoao Jianghu lore and bridge narrative outcomes to major branches via event-effect --branch.";
    return immortal
      ? `${base} Permit reasonable Sword Immortal feats via check --skill yujian|dao + event-effect/memory add/story.`
      : base;
  }
  const base =
    "保持顶部单行 HUD，禁 1/2/3 菜单与内部 ID 泄露；严格遵守 NPC 认知边界（knows_immortal 为 false 者只当玩家是凡人，严禁提及飞剑/道法/剑仙）；其余剧情可依《笑傲江湖》临场协调。";
  return immortal
    ? `${base} 须容许剑仙合理壮举（check --skill yujian|dao 配合 event-effect/memory add/story 落盘）。`
    : base;
}

export function maybeGmHint(player, config, { force = false, lang = "zh", ended = false } = {}) {
  const immortal = isShushanImmortal(player);
  if (ended) return getGmHint(lang, immortal, true);
  if (force) return getGmHint(lang, immortal, false);
  const interval = config?.gm_hint_interval ?? 8;
  if (interval > 0 && player?.turn_count > 0 && player.turn_count % interval === 0) {
    return getGmHint(lang, immortal, false);
  }
  return null;
}

export function buildHud(save, worldData) {
  const { meta, player, world } = save;
  const lang = meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[player.room_id];
  const roomName = room ? (room.name[lang] ?? room.name.zh) : player.room_id;
  const immortal = isShushanImmortal(player);

  const hud = {
    player_name: player.name,
    room_name: roomName,
    time: formatVirtualTime(world.time, lang),
    hp: `${player.stats.hp}/${player.stats.hp_max}`,
    neili: `${player.stats.neili}/${player.stats.neili_max}`,
    jingli: `${player.stats.jingli}/${player.stats.jingli_max}`,
    food: immortal ? SHUSHAN_FOOD_DISPLAY : player.stats.food,
    silver: player.silver,
  };

  if (immortal && player.faction_title) {
    hud.title = `${lang === "en" ? "Shushan Sword Immortal" : "蜀山剑仙"}·${player.faction_title}`;
  } else if (immortal) {
    hud.title = lang === "en" ? "Shushan Sword Immortal" : "蜀山剑仙";
  } else if (player.faction_title) {
    hud.title = player.faction_title;
  }

  return hud;
}

function collectRelevantMemories(save, roomNpcs) {
  const mems = save.memories || {};
  const result = [];
  const pushEntries = (entries) => {
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      result.push(`[${item.time}] ${item.text}`);
    }
  };
  pushEntries(mems.player);
  pushEntries(mems[`room:${save.player.room_id}`]);
  for (const npc of roomNpcs) {
    pushEntries(mems[`npc:${npc.id}`]);
  }
  return result;
}

export function buildContext(save, worldData) {
  const { meta, player, world } = save;
  const lang = meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[player.room_id];

  const roomNpcs = [];
  for (const [npcId, npcState] of Object.entries(world.npcs || {})) {
    if (npcState.alive && npcState.room_id === player.room_id) {
      const tpl = worldData.npcsById[npcId];
      if (tpl && isNpcVisible(tpl, save)) {
        const tier = getAffinityTier(npcState.affinity ?? 0);
        const entry = {
          id: npcId,
          name: tpl.name[lang] ?? tpl.name.zh,
          rumor_scope: tpl.rumor_scope ?? "local_only",
          affinity: npcState.affinity ?? 0,
          affinity_tier: tier[lang],
          relation: npcState.relation ?? tier.id,
          ...(npcState.is_companion ? { is_companion: true } : {}),
          ...(npcState.inner_disciple ? { inner_disciple: true } : {}),
          ...(tpl.is_sect_steward ? { is_sect_steward: true, sect_id: tpl.sect_id } : {}),
          ...(tpl.is_dojo_master ? { is_dojo_master: true } : {}),
          ...(npcState.secret_granted ? { secret_granted: true } : {}),
        };
        if (isShushanImmortal(player)) {
          entry.knows_immortal = Boolean(npcState.knows_immortal);
        }
        roomNpcs.push(entry);
      }
    }
  }

  const groundIds = world.ground_items?.[player.room_id] || [];
  const roomItems = groundIds.map((itemId) => {
    const tpl = worldData.itemsById[itemId] ?? save.story_db?.custom_items?.[itemId];
    return {
      id: itemId,
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : itemId,
    };
  });
  const hasFetchQuest = (world.quests?.active || []).some((q) => q.id === "fetch_water");
  if (
    player.room_id === "well" &&
    hasFetchQuest &&
    !hasInvItem(player, "water_bucket") &&
    !roomItems.some((item) => item.id === "water_bucket")
  ) {
    const tpl = worldData.itemsById.water_bucket;
    roomItems.push({
      id: "water_bucket",
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : "water_bucket",
      action_hint: "take water_bucket",
    });
  }

  const flags = world.flags || {};
  const sandboxFlags = {};
  for (const [k, v] of Object.entries(flags)) {
    if (k.startsWith("sb_")) sandboxFlags[k] = v;
  }

  return {
    room_id: player.room_id,
    exits: room ? Object.entries(room.exits).filter(([, destId]) => isRoomVisible(worldData.roomsById[destId], save)).map(([d]) => d) : [],
    npcs: roomNpcs,
    items: roomItems,
    active_combat: world.active_combat ?? null,
    story_state: {
      qingshui_unlocked: !world.npcs?.bandit_boss?.alive,
      sect: player.sect || null,
      sect_state: player.sect_state || null,
      sect_affinity: world.sect_affinity || null,
      faction_title: player.faction_title || null,
      companions: Object.entries(world.npcs || {}).filter(([, s]) => s.alive && s.is_companion).map(([id]) => id),
      inner_masters: Array.isArray(player.inner_masters) ? player.inner_masters : [],
      resolved_branches: TRACKED_STORY_BRANCHES.filter((b) => Boolean(flags[b])),
      pending_branches: TRACKED_STORY_BRANCHES.filter((b) => !flags[b]),
      sandbox_flags: sandboxFlags,
    },
    story_graph: buildStoryGraphSummary(save, lang),
    memories: collectRelevantMemories(save, roomNpcs),
    image_ref: "./image/map.svg",
    ascii_map: renderAsciiMap(worldData, player.explored_rooms, player.room_id, lang),
  };
}
