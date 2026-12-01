import { getAffinityTier } from "./formulas.js";
import { SECTS } from "./sects.js";
import { formatVirtualTime } from "./time.js";

export const SHUSHAN_ORIGIN_TAG = "shushan_sword_immortal";
export const SHUSHAN_FLYING_SWORD_ID = "shushan_flying_sword";
export const SHUSHAN_IMMORTAL_STAT = 9999;
export const SHUSHAN_FOOD_DISPLAY = "—";
export const SHUSHAN_ATTR_DISPLAY = "—";
export const SHUSHAN_INTERNAL_ATTR = 20;
export const GAME_CEILING_EFF_LEVEL = 108;
export const GAME_CEILING_JIALI = 108;
export const GAME_CEILING_ATTR = 30;
export const GAME_CEILING_WEAPON_ATK = 34;
export const GAME_CEILING_VARIANCE = 1.1;
export const GAME_CEILING_BURST_MULT = 2.5;
export const GAME_CEILING_BUSY_ROUNDS = 2;
export const SHUSHAN_IMMUNITIES = Object.freeze([
  "hunger",
  "severe_injury",
  "near_death",
  "negative_status",
  "qi_deviation",
  "natural_aging",
]);

export const SHUSHAN_FLYING_SWORD_ITEM = Object.freeze({
  id: SHUSHAN_FLYING_SWORD_ID,
  name: { zh: "蜀山飞剑", en: "Shushan Flying Sword" },
  type: "weapon",
  weapon_type: "sword",
  atk: 22,
  price: null,
  sell_price: null,
  shop_npc: null,
  undroppable: true,
  is_quest_item: false,
  effects: { atk: 22 },
  desc: {
    zh: "蜀山峨嵋剑仙本命飞剑，剑光澄澈如秋水，攻击力 +22，可心念相通、御剑飞行与千里御剑对敌。",
    en: "A Shushan Emei Sword Immortal's bound flying sword (+22 ATK), attuned to the mind for sword flight and ranged flying-sword combat.",
  },
});

export const SHUSHAN_SPELLS = Object.freeze({
  wulei: {
    id: "wulei",
    name: { zh: "五雷正法", en: "Five Thunders Spell" },
    neili_cost: 20,
    combat: true,
    out_of_combat: false,
    desc: {
      zh: "蜀山峨嵋镇魔道法，召引天雷轰击强敌，按《笑傲江湖》大世界真顶格效果结算（有效等级 108、满加力 108、神兵/绝招顶格倍率与上限波动必中，并附带 2 招 npc_busy）。",
      en: "Shushan Emei thunder incantation calling down heavenly lightning at the expanded world's true maximum ceiling effect (108 effective skill, 108 jiali, top weapon/burst multiplier & variance, guaranteed hit, 2 npc_busy).",
    },
  },
  qingxin: {
    id: "qingxin",
    name: { zh: "太清回元咒", en: "Taiqing Restoration Spell" },
    neili_cost: 15,
    combat: true,
    out_of_combat: true,
    heal_hp: 60,
    heal_jingli: 25,
    desc: {
      zh: "以太清道气调和脏腑元神，耗 15 内力恢复 60 气血与 25 精力，战内外皆可施展。",
      en: "Circulates Taiqing Daoist Qi for 15 Neili to restore 60 HP and 25 Jingli, usable in or out of combat.",
    },
  },
  huti: {
    id: "huti",
    name: { zh: "先天八卦护体", en: "Bagua Sword-Light Ward" },
    neili_cost: 15,
    combat: true,
    out_of_combat: true,
    shield_charges: 3,
    reflect_dmg: 8,
    desc: {
      zh: "凝剑光与先天八卦成护体罡罩（3 层），受击减伤 50% 并反震敌手 8 点剑气伤。",
      en: "Conjures a 3-charge Bagua sword-light ward that halves incoming hit damage and reflects 8 sword-Qi damage.",
    },
  },
  tianyan: {
    id: "tianyan",
    name: { zh: "天眼灵觉", en: "Heavenly Eye Sense" },
    neili_cost: 10,
    combat: false,
    out_of_combat: true,
    desc: {
      zh: "必须指定当前场景内的观察目标（exert tianyan <npc_id>）方能开启；静默洞察该目标的五维属性、潜力、阅历、气血内力与所修武学（等效对目标执行 status），不透视未探地图或远方人物。",
      en: "Must specify an in-room target (exert tianyan <npc_id>) to activate; quietly inspects the target's 5-dim attributes, potential, exp, HP/Neili, and martial arts (equivalent to status on target) without spoiling distant rooms or NPCs.",
    },
  },
});

function normalizeText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\s"'“”‘’《》【】\[\]()（）·・,，。:：;；]/g, "").trim();
}

/**
 * Check if opening declaration matches:
 * name === "楚长生" AND sect === "蜀山峨嵋" (also accepts common variant "蜀山峨眉").
 */
export function matchesShushanImmortalStart(playerName, sect) {
  const normName = normalizeText(playerName);
  const normSect = normalizeText(sect);
  if (normName !== "楚长生") return false;
  return normSect === "蜀山峨嵋" || normSect === "蜀山峨眉";
}

export function isShushanImmortal(player) {
  return player?.origin_tag === SHUSHAN_ORIGIN_TAG;
}

export function revealImmortalToRoomNpcs(save, roomId) {
  if (!isShushanImmortal(save?.player) || !roomId) return [];
  const revealed = [];
  for (const [npcId, npcState] of Object.entries(save.world?.npcs || {})) {
    if (npcState.alive && npcState.room_id === roomId && !npcState.knows_immortal) {
      npcState.knows_immortal = true;
      revealed.push(npcId);
    }
  }
  return revealed;
}

export const SHUSHAN_PILLS = Object.freeze({
  qianyuan_dan: {
    id: "qianyuan_dan",
    name: { zh: "乾元丹", en: "Qianyuan Elixir" },
    type: "consumable",
    is_shushan_pill: true,
    usable_in_combat: false,
    price: null,
    sell_price: null,
    undroppable: false,
    is_quest_item: false,
    gift_affinity: 35,
    desc: {
      zh: "蜀山炼制之先天灵丹，服之可永久增进 150 点江湖阅历（资历）与 120 点潜能；赠予江湖中人可得极高好感。",
      en: "A primordial Shushan elixir granting +150 permanent EXP and +120 potential; greatly prized as a gift.",
    },
  },
  longhu_dan: {
    id: "longhu_dan",
    name: { zh: "龙虎丹", en: "Dragon-Tiger Elixir" },
    type: "consumable",
    is_shushan_pill: true,
    usable_in_combat: false,
    price: null,
    sell_price: null,
    undroppable: false,
    is_quest_item: false,
    gift_affinity: 35,
    desc: {
      zh: "蜀山龙虎大丹，服之可永久额外拓宽 5~10 点加力上限；赠予习武之人可得极高好感。",
      en: "A Dragon-Tiger elixir that permanently raises max Jiali cap by +5 to +10; greatly prized as a gift.",
    },
  },
  qingxin_dan: {
    id: "qingxin_dan",
    name: { zh: "清心丹", en: "Pure-Heart Elixir" },
    type: "consumable",
    is_shushan_pill: true,
    usable_in_combat: true,
    price: null,
    sell_price: null,
    undroppable: false,
    is_quest_item: false,
    gift_affinity: 32,
    desc: {
      zh: "蜀山太清辟毒灵丹，战内外皆可服用，瞬间清除中毒、走火入魔及一切负面状态并调和气血；赠予江湖中人可得极高好感。",
      en: "A purifying elixir usable in or out of combat that dispels poison, Qi deviation, and all negative debuffs.",
    },
  },
  hunyuan_dan: {
    id: "hunyuan_dan",
    name: { zh: "混元丹", en: "Hunyuan Longevity Elixir" },
    type: "consumable",
    is_shushan_pill: true,
    usable_in_combat: false,
    price: null,
    sell_price: null,
    undroppable: false,
    is_quest_item: false,
    gift_affinity: 40,
    desc: {
      zh: "蜀山延寿至宝，凡人服之可永久增寿 15 载（并强健体魄），剑仙服之略益修为；乃江湖人人渴求的无上厚礼。",
      en: "A treasured longevity elixir granting mortals +15 years of natural lifespan; an unmatched gift in the Jianghu.",
    },
  },
  huisheng_dan: {
    id: "huisheng_dan",
    name: { zh: "回生丹", en: "Resurrection Elixir" },
    type: "consumable",
    is_shushan_pill: true,
    usable_in_combat: true,
    price: null,
    sell_price: null,
    undroppable: false,
    is_quest_item: false,
    gift_affinity: 35,
    desc: {
      zh: "蜀山起死回生仙丹，战内外皆可服用，立时将气血与内力双双补至满盈；赠予江湖中人可得极高好感。",
      en: "A life-restoring elixir usable in or out of combat that immediately refills HP and Neili to 100%.",
    },
  },
});

export const SHUSHAN_PILL_IDS = Object.freeze(Object.keys(SHUSHAN_PILLS));

export const NPC_CHERISHED_RECIPIENTS = Object.freeze({
  linghu_chong: "ren_yingying",
  ren_yingying: "linghu_chong",
  liu_zhengfeng: "qu_yang",
  qu_yang: "liu_zhengfeng",
  lin_zhennan: "lin_pingzhi",
  lin_pingzhi: "lin_zhennan",
  xiang_wentian: "ren_woxing",
  ren_woxing: "ren_yingying",
  yilin: "linghu_chong",
  granny_zhang: "xiaoer",
  yue_buqun: "linghu_chong",
});

export function getShushanItemTemplate(itemId) {
  if (itemId === SHUSHAN_FLYING_SWORD_ID) return SHUSHAN_FLYING_SWORD_ITEM;
  return SHUSHAN_PILLS[itemId] ?? null;
}

export function decideNpcPillAction(npcTpl, npcState, pillId, rng = null) {
  const injured = (npcState?.hp ?? npcTpl?.hp_max ?? 100) < (npcTpl?.hp_max ?? 100) * 0.7;
  if (injured && (pillId === "huisheng_dan" || pillId === "qingxin_dan")) {
    return { decision: "consume", intended_recipient: null };
  }
  const cherished = NPC_CHERISHED_RECIPIENTS[npcTpl?.id] ?? null;
  const selflessElders = new Set(["fangzheng", "chongxu", "dingxian", "feng_qingyang", "fangsheng"]);
  const ambitiousFighters = new Set(["zuo_lengchan", "yu_canghai", "tian_boguang", "dongfang_bubai", "fei_bin", "bandit_boss"]);

  let keepChance = 0.5;
  if (cherished || selflessElders.has(npcTpl?.id)) {
    keepChance = 0.65;
  } else if (ambitiousFighters.has(npcTpl?.id) && (pillId === "qianyuan_dan" || pillId === "longhu_dan")) {
    keepChance = 0.3;
  }

  const roll = rng ? rng.next("npc_pill_decision") : Math.random();
  if (roll < keepChance) {
    return { decision: "keep_treasure", intended_recipient: cherished };
  }
  return { decision: "consume", intended_recipient: null };
}

export function applyPillToNpc(npcTpl, npcState, pillId, rng = null) {
  if (!Array.isArray(npcState.consumed_pills)) npcState.consumed_pills = [];
  npcState.consumed_pills.push(pillId);

  let effects = {};
  if (pillId === "qianyuan_dan") {
    npcState.taught_eff_bonus = Math.min(25, (npcState.taught_eff_bonus ?? 0) + 4);
    npcState.exp_bonus = (npcState.exp_bonus ?? 0) + 150;
    npcState.potential_bonus = (npcState.potential_bonus ?? 0) + 120;
    effects = { exp_gained: 150, potential_gained: 120, eff_bonus_gained: 4 };
  } else if (pillId === "longhu_dan") {
    const jialiGain = rng ? rng.int(5, 10, "npc_longhu_jiali") : 7;
    npcState.jiali_bonus = (npcState.jiali_bonus ?? 0) + jialiGain;
    effects = { jiali_bonus_gained: jialiGain, total_jiali_bonus: npcState.jiali_bonus };
  } else if (pillId === "qingxin_dan") {
    npcState.tactical_debuff = null;
    npcState.debuffs = [];
    const beforeHp = npcState.hp;
    const beforeNl = npcState.neili;
    npcState.hp = Math.min(npcState.hp_max, npcState.hp + 30);
    npcState.neili = Math.min(npcState.neili_max, npcState.neili + 30);
    effects = {
      negative_effects_cleared: true,
      hp_gained: npcState.hp - beforeHp,
      neili_gained: npcState.neili - beforeNl,
    };
  } else if (pillId === "hunyuan_dan") {
    npcState.lifespan_bonus = (npcState.lifespan_bonus ?? 0) + 15;
    npcState.hp_max += 80;
    npcState.hp = Math.min(npcState.hp_max, npcState.hp + 80);
    effects = { lifespan_gained: 15, hp_max_gained: 80 };
  } else if (pillId === "huisheng_dan") {
    const hpGain = npcState.hp_max - npcState.hp;
    const nlGain = npcState.neili_max - npcState.neili;
    npcState.hp = npcState.hp_max;
    npcState.neili = npcState.neili_max;
    effects = { full_restore: true, hp_gained: hpGain, neili_gained: nlGain };
  }
  return { pill_id: pillId, effects };
}

/**
 * Shushan Sword Immortal is immune to severe injury / near-death:
 * HP never drops below 50% of hp_max (5000/9999).
 */
export function clampImmortalHp(player, nextHp) {
  const floor = Math.ceil((player?.stats?.hp_max ?? SHUSHAN_IMMORTAL_STAT) * 0.5);
  return Math.max(floor, Math.min(player?.stats?.hp_max ?? SHUSHAN_IMMORTAL_STAT, nextHp));
}

export function getNumericAttr(player, key, fallback = SHUSHAN_INTERNAL_ATTR) {
  const raw = player?.attrs?.[key];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : fallback;
}

/**
 * Build a status-equivalent snapshot for a single inspected NPC under Heavenly Eye Sense (exert tianyan <npc_id>).
 */
export function buildNpcTianyanStatus(npcTpl, npcState, worldData, lang = "zh") {
  const eff = (npcTpl.effective_level ?? 0) + (npcState?.taught_eff_bonus ?? 0);
  const clampAttr = (v) => Math.min(30, Math.max(10, v));
  const base = eff <= 0 ? 12 : Math.min(30, 14 + Math.floor(eff / 4));
  const defaultAttrs = {
    str: clampAttr(base + Math.floor((npcTpl.weapon_atk ?? 0) / 8) - 1),
    int: clampAttr(
      base + (npcTpl.rumor_scope === "insider_secret" ? 3 : npcTpl.rumor_scope === "jianghu_rumor" ? 1 : 0)
    ),
    con: clampAttr(12 + Math.floor((npcTpl.hp_max ?? 100) / 60)),
    dex: clampAttr(
      base +
        ((npcTpl.secret_skills || []).some((s) => s.includes("dodge") || s.includes("kuihua") || s.includes("dugu"))
          ? 3
          : 0)
    ),
    fuyuan: clampAttr(
      14 +
        (npcTpl.rumor_scope === "insider_secret" ? 6 : npcTpl.rumor_scope === "jianghu_rumor" ? 3 : 0) +
        (npcTpl.persona ? 2 : 0)
    ),
  };
  const attrs = npcTpl.attrs
    ? {
        str: npcTpl.attrs.str ?? defaultAttrs.str,
        int: npcTpl.attrs.int ?? defaultAttrs.int,
        con: npcTpl.attrs.con ?? defaultAttrs.con,
        dex: npcTpl.attrs.dex ?? defaultAttrs.dex,
        fuyuan: npcTpl.attrs.fuyuan ?? defaultAttrs.fuyuan,
      }
    : defaultAttrs;

  const exp = (typeof npcTpl.exp === "number" ? npcTpl.exp : eff <= 0 ? 0 : eff * eff * 2) + (npcState?.exp_bonus ?? 0);
  const potential = (typeof npcTpl.potential === "number" ? npcTpl.potential : eff <= 0 ? 0 : eff * 15) + (npcState?.potential_bonus ?? 0);

  const skillIds = Array.from(
    new Set([...(npcTpl.teaches_skills || []), ...(npcTpl.secret_skills || []), ...(npcState?.learned_skills || [])])
  );
  const skills = {};
  const estLevel = Math.min(60, Math.max(10, Math.round(eff * 0.85)));
  for (const sid of skillIds) {
    const sTpl = worldData?.skillsById?.[sid];
    skills[sid] = {
      name: sTpl ? (sTpl.name?.[lang] ?? sTpl.name?.zh ?? sid) : sid,
      category: sTpl?.category ?? "special",
      slot: sTpl?.slot ?? null,
      tier: sTpl?.tier ?? 1,
      power_bonus: sTpl?.power_bonus ?? 0,
      level: estLevel,
    };
  }

  const sectInfo = npcTpl.sect_id ? SECTS[npcTpl.sect_id] : null;
  const tier = getAffinityTier(npcState?.affinity ?? 0);

  return {
    id: npcTpl.id,
    name: npcTpl.name?.[lang] ?? npcTpl.name?.zh ?? npcTpl.id,
    sect: sectInfo ? (sectInfo.name?.[lang] ?? sectInfo.name?.zh) : null,
    rumor_scope: npcTpl.rumor_scope ?? "local_only",
    affinity: npcState?.affinity ?? 0,
    relation: npcState?.relation ?? tier.id,
    attrs,
    stats: {
      hp: npcState?.hp ?? npcTpl.hp_max,
      hp_max: npcState?.hp_max ?? npcTpl.hp_max,
      neili: npcState?.neili ?? npcTpl.neili_max,
      neili_max: npcState?.neili_max ?? npcTpl.neili_max,
    },
    exp,
    potential,
    effective_level: eff,
    weapon_atk: npcTpl.weapon_atk ?? 0,
    default_jiali: (npcTpl.default_jiali ?? 0) + (npcState?.jiali_bonus ?? 0),
    jiali_bonus: npcState?.jiali_bonus ?? 0,
    lifespan_bonus: npcState?.lifespan_bonus ?? 0,
    personal_treasures: Array.isArray(npcState?.personal_treasures) ? [...npcState.personal_treasures] : [],
    allowed_modes: npcTpl.allowed_modes ?? [],
    skills,
    boss_skills: npcTpl.boss_skills ? Object.keys(npcTpl.boss_skills) : [],
    knows_immortal: Boolean(npcState?.knows_immortal),
  };
}

export function buildShushanIdentity() {
  return {
    id: SHUSHAN_ORIGIN_TAG,
    title: { zh: "蜀山剑仙", en: "Shushan Sword Immortal" },
    sect: { zh: "蜀山峨嵋", en: "Shushan Emei" },
    origin_world: {
      zh: "蜀山剑侠传",
      en: "Legend of the Zu Mountain Swordsmen",
    },
    description: {
      zh: "自《蜀山剑侠传》世界穿越而来的蜀山峨嵋剑仙，气血/内力/精力皆为 9999/9999，四维属性与饱食度皆显示为 —（习练任何凡俗武学皆无门槛限制，饮食仅为品味美食），打坐一个时辰全状态恢复，免疫重伤、濒死与一切负面状态；可御剑飞行、单目标天眼灵觉察看属性武学、施展真顶格飞剑与道法对敌，并允许依剑仙本色施展劈山破阵等叙事壮举。",
      en: "A Shushan Emei Sword Immortal transmigrated from Legend of the Zu Mountain Swordsmen (9999 HP/Neili/Jingli, attrs & food '—', zero martial arts thresholds, immune to hunger/severe injury/near-death/debuffs, 1-shichen meditation full restore; masters sword flight, single-target Heavenly Eye inspection, true-ceiling flying-sword & Daoist combat, and narrative Immortal feats).",
    },
    abilities: ["sword_flight", "daoist_magic", "flying_sword_combat", "immortal_feats", "zero_martial_thresholds"],
    immunities: [...SHUSHAN_IMMUNITIES],
  };
}

export function formatShushanIdentity(player, lang = "zh") {
  if (!isShushanImmortal(player)) return null;
  const id = player.identity || buildShushanIdentity();
  return {
    id: id.id,
    title: id.title?.[lang] ?? id.title?.zh ?? "蜀山剑仙",
    sect: id.sect?.[lang] ?? id.sect?.zh ?? "蜀山峨嵋",
    origin_world: id.origin_world?.[lang] ?? id.origin_world?.zh ?? "蜀山剑侠传",
    description: id.description?.[lang] ?? id.description?.zh ?? "",
    abilities: id.abilities ?? ["sword_flight", "daoist_magic", "flying_sword_combat", "immortal_feats", "zero_martial_thresholds"],
    immunities: id.immunities ?? [...SHUSHAN_IMMUNITIES],
    commands: {
      sword_flight: "go fly <room_id>",
      daoist_magic_out_of_combat: "exert <qingxin|huti|tianyan <npc_id>|recover>",
      daoist_magic_in_combat: "fight <npc_id> --action dao [--spell <wulei|qingxin|huti>]",
      flying_sword_combat: "fight <npc_id> --action yujian",
      narrative_feat: "check --skill <yujian|dao> [--diff hard]",
      meditate_full_restore: "train meditate --shichen 1",
    },
  };
}

/**
 * Mutates an initial save object to awaken the Shushan Sword Immortal origin.
 */
export function applyShushanImmortalStart(save, lang = "zh") {
  const { meta, player, world, memories } = save;
  const identity = buildShushanIdentity();

  player.sect = "蜀山峨嵋";
  player.origin_tag = SHUSHAN_ORIGIN_TAG;
  player.identity = identity;
  player.dao_shield = 0;
  player.starting_age = null;
  player.lifespan_max = null;
  player.last_mortality_month = 0;

  // Immortal stats: 9999/9999 HP, Neili, Jingli; Attrs & Food = "—" (immune to hunger & martial thresholds)
  player.attrs = {
    str: SHUSHAN_ATTR_DISPLAY,
    int: SHUSHAN_ATTR_DISPLAY,
    con: SHUSHAN_ATTR_DISPLAY,
    dex: SHUSHAN_ATTR_DISPLAY,
  };
  player.stats.hp = SHUSHAN_IMMORTAL_STAT;
  player.stats.hp_max = SHUSHAN_IMMORTAL_STAT;
  player.stats.neili = SHUSHAN_IMMORTAL_STAT;
  player.stats.neili_max = SHUSHAN_IMMORTAL_STAT;
  player.stats.jingli = SHUSHAN_IMMORTAL_STAT;
  player.stats.jingli_max = SHUSHAN_IMMORTAL_STAT;
  player.stats.food = SHUSHAN_FOOD_DISPLAY;

  player.skills.basic_force = { level: 15, progress: 0 };
  player.skills.basic_sword = { level: 15, progress: 0 };
  player.skills.basic_dodge = { level: 15, progress: 0 };

  if (!player.inventory.some((item) => item.id === SHUSHAN_FLYING_SWORD_ID)) {
    player.inventory.unshift({
      id: SHUSHAN_FLYING_SWORD_ID,
      qty: 1,
      undroppable: true,
    });
  }
  player.equipped_weapon = SHUSHAN_FLYING_SWORD_ID;

  world.flags.shushan_immortal = true;
  meta.sect = "蜀山峨嵋";
  meta.origin_tag = SHUSHAN_ORIGIN_TAG;

  const note =
    lang === "en"
      ? "Shushan Emei Sword Immortal from Zu Mountain; 9999 stats, attrs/food '—', zero martial thresholds, immune to hunger/injury/debuffs."
      : "自《蜀山剑侠传》穿越而来的蜀山峨嵋剑仙，三元9999、属性与饱食为—、习武无门槛、免疫重伤负面，通飞剑道法。";

  if (!Array.isArray(memories.player)) {
    memories.player = [];
  }
  memories.player.push({
    time: formatVirtualTime(world.time, lang),
    text: note,
    pinned: true,
  });

  return save;
}
