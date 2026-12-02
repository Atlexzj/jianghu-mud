import { ERROR_CODES, SoftError } from "./errors.js";
import { formatVirtualTime } from "./time.js";

/**
 * 21-sided Jianghu Story Encounter Die (d21).
 * Each face (1..21) maps to an iconic Xiaoao Jianghu story character.
 * Hidden/spoiler-gated NPCs (Feng Qingyang, imprisoned Ren Woxing, Dongfang Bubai, Huang Shang)
 * are intentionally excluded to preserve canon anti-spoiler rules.
 */
export const D21_ENCOUNTER_TABLE = Object.freeze([
  {
    face: 1,
    npc_id: "linghu_chong",
    faction: "huashan",
    alignment: "righteous",
    hook: {
      zh: "路旁酒肆或官道石亭中，一名衣衫微敞的青年剑客正提着酒葫芦独饮，眉宇间洒脱不羁。",
      en: "A carefree young swordsman drinks alone from a wine gourd by the roadside.",
    },
  },
  {
    face: 2,
    npc_id: "ren_yingying",
    faction: "sunmoon",
    alignment: "unorthodox",
    hook: {
      zh: "轻纱遮面的白衣少女立于树影之下，身旁隐约有几名江湖豪客肃立听令，气质清冷出尘。",
      en: "A veiled maiden in white stands beneath the trees, radiating quiet authority over nearby Jianghu wanderers.",
    },
  },
  {
    face: 3,
    npc_id: "yilin",
    faction: "beiyue_hengshan",
    alignment: "righteous",
    hook: {
      zh: "一位身着灰布僧衣的年轻小尼姑手捧化缘钵沿街缓行，神色纯善却带着几分怯意。",
      en: "A gentle young Hengshan nun walks quietly with her alms bowl, eyes full of kindness.",
    },
  },
  {
    face: 4,
    npc_id: "tian_boguang",
    faction: "rogue",
    alignment: "villain",
    hook: {
      zh: "一名腰悬快刀、眼神轻佻的青衫浪子斜倚墙角打量路人，脚下步法轻盈得异乎寻常。",
      en: "A rakish rogue with a fast saber leans casually against a wall, scanning passersby with light footwork.",
    },
  },
  {
    face: 5,
    npc_id: "lin_pingzhi",
    faction: "fuwei",
    alignment: "righteous",
    hook: {
      zh: "一名眉目俊朗的锦衣少年牵马而过，腰间佩剑擦得锃亮，神情间带着几分世家公子的傲气与警惕。",
      en: "A sharp-featured young scion leads a horse past, sword polished bright and gaze proud yet guarded.",
    },
  },
  {
    face: 6,
    npc_id: "xiang_wentian",
    faction: "sunmoon",
    alignment: "unorthodox",
    hook: {
      zh: "一名长须飘洒、身材高大的雄壮汉子牵着一匹黑马迎面走来，目光如电，气度豪迈非凡。",
      en: "A tall, bearded hero of commanding presence leads a black steed down the road with flashing eyes.",
    },
  },
  {
    face: 7,
    npc_id: "lan_fenghuang",
    faction: "wudu",
    alignment: "unorthodox",
    hook: {
      zh: "清脆的银铃声由远及近，一名身着苗疆彩裙、腰缠银饰的娇艳女子笑盈盈地走来，袖间隐有异香。",
      en: "Silver bells chime as a vibrant Miao woman in embroidered silks approaches with a playful smile.",
    },
  },
  {
    face: 8,
    npc_id: "liu_zhengfeng",
    faction: "hengshan",
    alignment: "righteous",
    hook: {
      zh: "一名中年文士装束的江湖人物手执长箫驻足远眺，眉宇温和儒雅，却隐约带着一丝心事。",
      en: "A refined middle-aged gentleman holding a flute pauses in thought, gentle yet faintly burdened.",
    },
  },
  {
    face: 9,
    npc_id: "qu_yang",
    faction: "sunmoon",
    alignment: "unorthodox",
    hook: {
      zh: "一名须发花白、怀抱古琴的瘦削老者缓步经过，神情淡泊雅致，似在倾听风声水韵。",
      en: "A slender, white-haired elder carrying an antique guqin walks past with serene, scholarly grace.",
    },
  },
  {
    face: 10,
    npc_id: "yu_canghai",
    faction: "qingcheng",
    alignment: "villain",
    hook: {
      zh: "一名身材矮小却双目精光四射的道袍老者带着两名青城弟子疾步穿过街口，神色阴鸷。",
      en: "A short Taoist master with piercing, calculating eyes strides past flanked by Qingcheng disciples.",
    },
  },
  {
    face: 11,
    npc_id: "mu_gaofeng",
    faction: "rogue",
    alignment: "villain",
    hook: {
      zh: "一名驼背畸形、面目狰狞的塞外头陀拖着沉重步子迎面而来，周身透着一股凶戾煞气。",
      en: "A hunchbacked frontier monk with a sinister glare lumbers down the street, exuding menace.",
    },
  },
  {
    face: 12,
    npc_id: "fei_bin",
    faction: "songshan",
    alignment: "villain",
    hook: {
      zh: "一名身穿黄衫、神态倨傲的中年汉子负手而行，腰间悬着嵩山派五岳令旗，气势凌人。",
      en: "An arrogant yellow-robed Songshan elder strolls past bearing a Five Mountains pennant.",
    },
  },
  {
    face: 13,
    npc_id: "yue_buqun",
    faction: "huashan",
    alignment: "righteous",
    hook: {
      zh: "一名青衫长须、仪态温文的儒雅中年负手缓行，举止端方从容，宛如饱学大儒。",
      en: "A dignified, bearded gentleman in azure robes walks with scholarly poise and measured gaze.",
    },
  },
  {
    face: 14,
    npc_id: "dingxian",
    faction: "beiyue_hengshan",
    alignment: "righteous",
    hook: {
      zh: "一名神色慈祥而威仪自生的高龄老尼携数名女弟子路过此地，步履沉稳，令人肃然起敬。",
      en: "A compassionate yet commanding elder abbess passes by with her disciples, inspiring quiet respect.",
    },
  },
  {
    face: 15,
    npc_id: "tianmen",
    faction: "taishan",
    alignment: "righteous",
    hook: {
      zh: "一名浓眉大眼、背负长剑的高大道长阔步走来，刚烈之气溢于言表，似正为某桩不平事动怒。",
      en: "A tall, fiery-eyed Taishan Taoist with a longsword on his back marches past, bristling with righteous heat.",
    },
  },
  {
    face: 16,
    npc_id: "chongxu",
    faction: "wudang",
    alignment: "righteous",
    hook: {
      zh: "一名鹤发童颜、手持拂尘的老道长飘然而过，目光澄澈温和，似能洞穿世间纷争。",
      en: "A serene, white-haired Wudang Taoist master glides past with a horsetail whisk and all-seeing calm.",
    },
  },
  {
    face: 17,
    npc_id: "fangzheng",
    faction: "shaolin",
    alignment: "righteous",
    hook: {
      zh: "一名披着朴素袈裟、眉目慈悲的老僧合十缓行，步步生禅，周遭喧嚣仿佛随之一静。",
      en: "A venerable Shaolin abbot in simple robes walks calmly with palms joined, quieting the bustle around him.",
    },
  },
  {
    face: 18,
    npc_id: "fangsheng",
    faction: "shaolin",
    alignment: "righteous",
    hook: {
      zh: "一名身材魁梧、神态宽厚的少林老僧正驻足观察街市动静，眼神仁厚却不失警觉。",
      en: "A broad-shouldered, kindly Shaolin elder observes the street with gentle yet watchful eyes.",
    },
  },
  {
    face: 19,
    npc_id: "xie_feng",
    faction: "gaibang",
    alignment: "righteous",
    hook: {
      zh: "一名衣衫虽旧却气度沉雄的汉子正与几名乞丐低声交谈，举手投足间尽显一帮之主威势。",
      en: "A weathered yet commanding leader speaks quietly with several beggars, clearly a figure of vast reach.",
    },
  },
  {
    face: 20,
    npc_id: "huangzhonggong",
    faction: "meizhuang",
    alignment: "neutral",
    hook: {
      zh: "一名清癯孤高、身着宽袖青袍的老者驻足古玩摊前细看琴谱，气韵脱俗，似不染俗尘。",
      en: "A gaunt, aloof scholar in wide sleeves examines antique scores with refined detachment.",
    },
  },
  {
    face: 21,
    npc_id: "zuo_lengchan",
    faction: "songshan",
    alignment: "villain",
    hook: {
      zh: "一名面容冷峻、双目隐含寒气的威严男子微服独行，所过之处旁人无不莫名屏息退避。",
      en: "A chillingly authoritative man in plain traveling clothes walks by; bystanders instinctively step aside.",
    },
  },
]);

const RIGHTEOUS_SECTS = new Set(["huashan", "hengshan", "beiyue_hengshan", "taishan", "shaolin", "wudang", "gaibang", "fuwei"]);
const UNORTHODOX_SECTS = new Set(["sunmoon", "wudu"]);
const VILLAIN_SECTS = new Set(["qingcheng", "songshan", "rogue"]);

function computeStanceSummary(save, entry, npcTpl) {
  const playerSect = save.player?.sect || null;
  const npcAffinity = save.world?.npcs?.[entry.npc_id]?.affinity ?? 0;
  const sectAffinity = save.world?.sect_affinities?.[entry.faction] ?? 0;

  let factionRelation = "neutral";
  if (playerSect && playerSect === entry.faction) {
    factionRelation = "same_sect";
  } else if (playerSect) {
    const playerIsRighteous = RIGHTEOUS_SECTS.has(playerSect);
    const playerIsUnorthodox = UNORTHODOX_SECTS.has(playerSect);
    if (playerIsRighteous && entry.alignment === "righteous") factionRelation = "allied_camp";
    else if (playerIsUnorthodox && entry.alignment === "unorthodox") factionRelation = "allied_camp";
    else if (playerIsRighteous && (entry.alignment === "villain" || entry.alignment === "unorthodox")) factionRelation = "opposing_camp";
    else if (playerIsUnorthodox && entry.alignment === "righteous") factionRelation = "opposing_camp";
    else if (VILLAIN_SECTS.has(playerSect) && entry.alignment === "righteous") factionRelation = "opposing_camp";
  }

  let effectiveScore = npcAffinity + Math.round(sectAffinity * 0.4);
  if (factionRelation === "same_sect") effectiveScore += 20;
  else if (factionRelation === "allied_camp") effectiveScore += 10;
  else if (factionRelation === "opposing_camp") effectiveScore -= 20;
  if (entry.alignment === "villain") effectiveScore -= 10;

  let stanceTier = "neutral";
  if (effectiveScore >= 50) stanceTier = "close";
  else if (effectiveScore >= 20) stanceTier = "cordial";
  else if (effectiveScore <= -20) stanceTier = "hostile";
  else if (effectiveScore < 0) stanceTier = "wary";

  return {
    player_sect: playerSect,
    npc_faction: entry.faction,
    npc_alignment: entry.alignment,
    faction_relation: factionRelation,
    npc_affinity: npcAffinity,
    sect_affinity: sectAffinity,
    effective_score: effectiveScore,
    stance_tier: stanceTier,
    persona: npcTpl?.persona ?? null,
    voice: npcTpl?.voice ?? null,
  };
}

/**
 * Restore any temporarily encountered story NPC back to their original room
 * when the player leaves the encounter room or clears the encounter.
 */
export function clearActiveEncounter(save) {
  const enc = save?.world?.active_encounter;
  if (!enc) return null;
  const npcState = save.world?.npcs?.[enc.npc_id];
  if (npcState && npcState.alive && !npcState.is_companion && enc.original_room_id) {
    if (npcState.room_id === enc.encounter_room_id) {
      npcState.room_id = enc.original_room_id;
    }
  }
  save.world.active_encounter = null;
  return enc;
}

/**
 * Roll the 21-sided Jianghu Story Encounter Die (d21) during a Jianghu task.
 * Moves the rolled living story NPC temporarily to the player's current room for live interaction,
 * and returns complete stance + affinity + persona guidance for the GM.
 */
export function rollD21Encounter(save, worldData, rng, { taskSource = "jianghu_task", forcedRoll = null, lang = "zh" } = {}) {
  const currentRoomId = save.player?.room_id;
  if (!currentRoomId) {
    throw new SoftError(ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM, "Player has no active room for d21 encounter.");
  }

  // Restore any previous lingering temporary encounter NPC first
  clearActiveEncounter(save);

  let chosen = null;
  let roll = null;

  if (forcedRoll !== null && forcedRoll !== undefined) {
    const n = Number(forcedRoll);
    if (!Number.isInteger(n) || n < 1 || n > 21) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid d21 roll '${forcedRoll}': must be an integer between 1 and 21.`,
        "Use: story encounter roll [--roll <1-21>]"
      );
    }
    roll = n;
    chosen = D21_ENCOUNTER_TABLE[n - 1];
  } else {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidateRoll =
        rng && typeof rng.int === "function"
          ? rng.int(1, 21)
          : Math.floor(Math.random() * 21) + 1;
      const entry = D21_ENCOUNTER_TABLE[candidateRoll - 1];
      const st = save.world?.npcs?.[entry.npc_id];
      if (!st || st.alive !== false) {
        roll = candidateRoll;
        chosen = entry;
        break;
      }
    }
    if (!chosen) {
      roll = 1;
      chosen = D21_ENCOUNTER_TABLE[0];
    }
  }

  const npcTpl = worldData.npcsById?.[chosen.npc_id];
  const npcState = save.world?.npcs?.[chosen.npc_id];
  const npcName = npcTpl ? (npcTpl.name[lang] ?? npcTpl.name.zh) : chosen.npc_id;
  const originalRoomId = npcState?.room_id ?? npcTpl?.room_id ?? null;

  // Move the story NPC temporarily into the player's room for direct interaction
  if (npcState && npcState.alive !== false) {
    npcState.room_id = currentRoomId;
  }

  const stance = computeStanceSummary(save, chosen, npcTpl);
  const encounter = {
    die: "d21",
    roll,
    task_source: taskSource,
    npc_id: chosen.npc_id,
    npc_name: npcName,
    encounter_room_id: currentRoomId,
    original_room_id: originalRoomId,
    hook: chosen.hook[lang] ?? chosen.hook.zh,
    rolled_at: formatVirtualTime(save.world?.time, lang),
    gm_guidance: {
      ...stance,
      directive:
        lang === "en"
          ? `d21 rolled ${roll} -> ${npcName} (${stance.stance_tier}, affinity ${stance.npc_affinity}, camp relation: ${stance.faction_relation}). Roleplay this encounter per persona/stance; player may talk, trade, spar, or fight. Adjust affinity via 'event-effect --affinity ${chosen.npc_id}:<delta>' after interaction.`
          : `21面骰掷出 ${roll} 点，偶遇故事人物【${npcName}】（立场：${stance.stance_tier}｜好感：${stance.npc_affinity}｜阵营关系：${stance.faction_relation}）。请 GM 依据双方立场、门派与好感度把控互动走向（结交、切磋、交易、合作或冲突），互动结束后用 \`event-effect --affinity ${chosen.npc_id}:<增减>\` 落盘好感变化。`,
    },
  };

  save.world.active_encounter = encounter;
  return encounter;
}

/**
 * Helper: detect whether the player currently has any active Jianghu task
 * (Yamen bounty, Escort Agency mission, or dynamic/sect outside-sect quest).
 */
export function hasActiveJianghuTask(save) {
  const activeBoards = save?.world?.board_state?.active || [];
  if (activeBoards.length > 0) return { active: true, source: activeBoards[0].board_type };
  if (save?.world?.sect_missions?.active) return { active: true, source: "sect_mission" };
  const dynQuests = (save?.story_db?.dynamic_quests || []).filter((q) => q.status === "active");
  if (dynQuests.length > 0) return { active: true, source: "sect_or_npc_quest" };
  return { active: false, source: null };
}
