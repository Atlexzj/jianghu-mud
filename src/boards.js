import { ERROR_CODES, SoftError } from "./errors.js";
import { addInvItem, hasInvItem, removeInvItem } from "./inventory.js";
import { ensureTempScenes } from "./scenes.js";
import { ensureStoryDb } from "./story_db.js";
import { formatVirtualTime, KE_PER_DAY, START_TOTAL_KE } from "./time.js";

export const BOARD_REFRESH_DAYS = 7;
export const MAX_ACTIVE_BOARD_TASKS = 3;
export const BOARD_TASKS_PER_CYCLE = 3;

const CITY_INFO = {
  fuzhou: {
    zh: "福州",
    en: "Fuzhou",
    yamen_npc: "yamen_head_fuzhou",
    escort_npc: "lin_zhennan",
    escort_room: "fuzhou",
  },
  hengyang: {
    zh: "衡阳",
    en: "Hengyang",
    yamen_npc: "yamen_head_hengyang",
    escort_npc: "escort_head_hengyang",
    escort_room: "hengyang_escort",
  },
  luoyang: {
    zh: "洛阳",
    en: "Luoyang",
    yamen_npc: "yamen_head_luoyang",
    escort_npc: "escort_head_luoyang",
    escort_room: "luoyang_escort",
  },
  meizhuang: {
    zh: "杭州",
    en: "Hangzhou",
    yamen_npc: "yamen_head_hangzhou",
    escort_npc: "escort_head_hangzhou",
    escort_room: "hangzhou_escort",
  },
};

const CITY_KEYS = Object.keys(CITY_INFO);

const CITY_BOUNTY_ROOMS = {
  fuzhou: { street: "fuzhou_street", wharf: "fuzhou_wharf", hideout: "fuzhou_temple" },
  hengyang: { street: "hengyang_street", wharf: "hengyang_wharf", hideout: "hengyang_valley" },
  luoyang: { street: "luoyang_street", wharf: "luoyang_wharf", hideout: "luoyang_yang_temple" },
  meizhuang: { street: "hangzhou_street", wharf: "hangzhou_wharf", hideout: "meizhuang_garden" },
};

const YAMEN_TARGET_META = {
  yamen_pickpocket: { spot: "street", must_kill: false, zh: "市井剪绺惯偷", en: "Notorious Market Pickpocket" },
  yamen_ruffian: { spot: "street", must_kill: false, zh: "欺行恶霸头子", en: "Extorting Street Bully" },
  yamen_smuggler: { spot: "wharf", must_kill: false, zh: "私盐暗渡主犯", en: "Salt Smuggler Ringleader" },
  yamen_lost_seal: { spot: "hideout", must_kill: false, zh: "窃印梁上君子", en: "Seal-Stealing Burglar" },
  yamen_horse_thief: { spot: "hideout", must_kill: false, zh: "城郊盗马贼首", en: "Horse Thief Captain" },
  yamen_counterfeit: { spot: "street", must_kill: false, zh: "伪银暗坊头目", en: "Counterfeit Den Master" },
  yamen_bandit_camp: { spot: "hideout", must_kill: true, zh: "近郊劫掠悍匪", en: "Outskirts Bandit Leader" },
  yamen_abduction: { spot: "street", must_kill: false, zh: "潜伏采花恶贼", en: "Elusive Abductor" },
  yamen_jailbreak: { spot: "hideout", must_kill: false, zh: "越狱血案重犯", en: "Escaped Martial Felon" },
  yamen_assassin: { spot: "hideout", must_kill: true, zh: "黑道冷面杀手", en: "Underworld Assassin" },
  yamen_cult_spy: { spot: "street", must_kill: false, zh: "城中暗桩主事", en: "Covert Spy Ringleader" },
  yamen_river_pirate: { spot: "wharf", must_kill: true, zh: "近岸水寇巨枭", en: "River Pirate Chief" },
};


export const YAMEN_TASK_POOL = [
  {
    id: "yamen_pickpocket",
    tier: 1,
    category: "bounty",
    title: { zh: "缉拿市井剪绺", en: "Apprehend Market Pickpocket" },
    desc: {
      zh: "【本城悬赏·{city}】近来{city}闹市频发剪绺窃案，官府悬赏捉拿惯偷归案，办妥即可直接结算赏银。",
      en: "[Local Bounty · {city}] A pickpocket plagues {city}'s market; settle the bounty directly in {city} once resolved.",
    },
    silver: [22, 32],
    exp: 45,
    pot: 40,
    affinity: 6,
  },
  {
    id: "yamen_ruffian",
    tier: 1,
    category: "bounty",
    title: { zh: "惩治欺行恶霸", en: "Subdue Market Bully" },
    desc: {
      zh: "【本城悬赏·{city}】地痞泼皮在{city}街市强收保护费，衙门贴榜征召义士缉拿，完成即刻领赏。",
      en: "[Local Bounty · {city}] Local thugs extort {city} merchants; subdue them to claim your reward immediately.",
    },
    silver: [28, 40],
    exp: 55,
    pot: 45,
    affinity: 7,
  },
  {
    id: "yamen_smuggler",
    tier: 1,
    category: "bounty",
    title: { zh: "码头查缉私盐", en: "Intercept Salt Smugglers" },
    desc: {
      zh: "【本城悬赏·{city}】夜半{city}码头有私盐船暗渡，协助截获赃货并拿获主犯，事毕当场结算。",
      en: "[Local Bounty · {city}] Smugglers move contraband salt at {city}'s wharf; intercept them for immediate payout.",
    },
    silver: [32, 45],
    exp: 60,
    pot: 50,
    affinity: 7,
  },
  {
    id: "yamen_lost_seal",
    tier: 2,
    category: "bounty",
    title: { zh: "城郊追查失窃官印", en: "Recover Stolen Official Seal" },
    desc: {
      zh: "【本城悬赏·{city}】{city}公文房备用官印失窃，线索指向城内破屋，寻回即可直接结算。",
      en: "[Local Bounty · {city}] A magistrate's seal vanished in {city}; recover it locally to settle the bounty.",
    },
    silver: [48, 68],
    exp: 85,
    pot: 75,
    affinity: 9,
  },
  {
    id: "yamen_horse_thief",
    tier: 2,
    category: "bounty",
    title: { zh: "城外缉捕盗马贼", en: "Hunt Local Horse Thieves" },
    desc: {
      zh: "【本城悬赏·{city}】一伙盗马贼潜伏在{city}近郊劫马，官府红榜悬赏，缉拿完毕即可领赏。",
      en: "[Local Bounty · {city}] Horse thieves strike near {city}; defeat them locally for immediate reward.",
    },
    silver: [52, 74],
    exp: 95,
    pot: 80,
    affinity: 10,
  },
  {
    id: "yamen_counterfeit",
    tier: 2,
    category: "bounty",
    title: { zh: "查封私铸伪银窝点", en: "Raid Counterfeit Silver Den" },
    desc: {
      zh: "【本城悬赏·{city}】{city}市面流出铅心伪银，查封城中暗坊并擒获头目，完成直接结算。",
      en: "[Local Bounty · {city}] Counterfeit silver circulates in {city}; raid the hidden den to claim the bounty.",
    },
    silver: [56, 78],
    exp: 100,
    pot: 85,
    affinity: 10,
  },
  {
    id: "yamen_bandit_camp",
    tier: 2,
    category: "bounty",
    title: { zh: "清剿近郊悍匪", en: "Clear Outskirts Bandit Gang" },
    desc: {
      zh: "【本城悬赏·{city}】{city}近郊盘踞悍匪劫掠行人，衙门悬赏江湖好手助剿，事毕直接结算。",
      en: "[Local Bounty · {city}] Bandits prey on travelers just outside {city}; clear them out to claim your bounty.",
    },
    silver: [62, 88],
    exp: 115,
    pot: 95,
    affinity: 11,
  },
  {
    id: "yamen_abduction",
    tier: 2,
    category: "bounty",
    title: { zh: "缉拿采花恶贼", en: "Capture Notorious Abductor" },
    desc: {
      zh: "【本城悬赏·{city}】狡猾采花贼潜入{city}作案，捉拿归案即可在城内直接结算重赏。",
      en: "[Local Bounty · {city}] An elusive criminal stalks {city}; capture him locally for an immediate reward.",
    },
    silver: [65, 90],
    exp: 120,
    pot: 100,
    affinity: 12,
  },
  {
    id: "yamen_jailbreak",
    tier: 3,
    category: "bounty",
    title: { zh: "通缉越狱重犯", en: "Recapture Escaped Felon" },
    desc: {
      zh: "【本城悬赏·{city}】身负血案的重犯自{city}大牢越狱潜逃仍在城中，擒获后直接结算重赏。",
      en: "[Local Bounty · {city}] A martial outlaw escaped {city}'s jail and hides in town; recapture him for top bounty.",
    },
    silver: [88, 118],
    exp: 150,
    pot: 130,
    affinity: 14,
  },
  {
    id: "yamen_assassin",
    tier: 3,
    category: "bounty",
    title: { zh: "悬红捉拿黑道杀手", en: "Bounty on Underworld Assassin" },
    desc: {
      zh: "【本城悬赏·{city}】黑道杀手仍在{city}城内潜伏，捉获或击杀后即可直接结算百金赏格。",
      en: "[Local Bounty · {city}] An underworld assassin hides inside {city}; stop him for an immediate grand bounty.",
    },
    silver: [95, 128],
    exp: 165,
    pot: 145,
    affinity: 15,
  },
  {
    id: "yamen_cult_spy",
    tier: 3,
    category: "bounty",
    title: { zh: "密查拿办城中暗桩", en: "Root Out Covert City Spy" },
    desc: {
      zh: "【本城悬赏·{city}】神秘势力在{city}布设暗桩刺探官府机密，拿办主事者即可直接结算。",
      en: "[Local Bounty · {city}] A covert operative gathers intelligence inside {city}; capture the ringleader locally.",
    },
    silver: [92, 125],
    exp: 160,
    pot: 140,
    affinity: 14,
  },
  {
    id: "yamen_river_pirate",
    tier: 3,
    category: "bounty",
    title: { zh: "围剿近岸水寇巨枭", en: "Defeat Local River Pirate Chief" },
    desc: {
      zh: "【本城悬赏·{city}】水寇巨枭盘踞{city}码头近岸劫船，官府悬红诛枭，战罢即可直接领赏。",
      en: "[Local Bounty · {city}] A river pirate chief threatens {city}'s wharf; defeat him for immediate payout.",
    },
    silver: [100, 135],
    exp: 180,
    pot: 155,
    affinity: 15,
  },
];

export const ESCORT_TASK_POOL = [
  {
    id: "escort_herbs",
    tier: 1,
    category: "escort",
    title: { zh: "护镖·珍稀药材", en: "Escort · Rare Medicinal Herbs" },
    desc: {
      zh: "将珍稀药材安全运抵{dest}；沿途随机可能遭遇劫镖，击退匪徒或平安抵达{dest}时直接结算赏银。",
      en: "Escort rare herbs to {dest}. Bandits may ambush en route; rewards settle automatically upon safe arrival.",
    },
    silver: [26, 38],
    exp: 50,
    pot: 45,
    affinity: 8,
  },
  {
    id: "escort_silk",
    tier: 1,
    category: "escort",
    title: { zh: "护镖·江南绸缎", en: "Escort · Fine Silk Bolts" },
    desc: {
      zh: "将上等绸缎押运至{dest}；沿途或有劫镖之险，平安运抵{dest}即当场结算酬劳。",
      en: "Escort fine silk to {dest}. Beware possible roadside ambushes; rewards settle automatically upon arrival.",
    },
    silver: [32, 46],
    exp: 60,
    pot: 55,
    affinity: 8,
  },
  {
    id: "escort_tea",
    tier: 1,
    category: "escort",
    title: { zh: "护镖·贡品名茶", en: "Escort · Tribute Tea Crates" },
    desc: {
      zh: "护送封缄贡茶前往{dest}；若遇劫镖须先击退匪徒，货物运抵{dest}时直接结算奖励。",
      en: "Guard tribute tea crates to {dest}. Repel any ambush; rewards settle immediately upon delivery.",
    },
    silver: [35, 50],
    exp: 65,
    pot: 60,
    affinity: 9,
  },
  {
    id: "escort_silver",
    tier: 2,
    category: "escort",
    title: { zh: "护镖·十万饷银", en: "Escort · Merchant Silver Bullion" },
    desc: {
      zh: "押运沉重银鞘前往{dest}票号；肥镖易遭绿林截杀，击败劫匪或平安运抵{dest}即直接结算。",
      en: "Escort heavy silver bullion to {dest}. Defeat any ambushers; payout settles automatically on arrival.",
    },
    silver: [58, 82],
    exp: 105,
    pot: 95,
    affinity: 11,
  },
  {
    id: "escort_antiques",
    tier: 2,
    category: "escort",
    title: { zh: "护镖·名家古玩", en: "Escort · Priceless Antiques" },
    desc: {
      zh: "护送前朝字画青铜器前往{dest}；无论有无劫镖，只要平安送达{dest}即刻结算厚酬。",
      en: "Escort priceless antiques to {dest}; rewards settle automatically once safely delivered.",
    },
    silver: [64, 90],
    exp: 115,
    pot: 100,
    affinity: 12,
  },
  {
    id: "escort_urgent_letter",
    tier: 3,
    category: "escort",
    title: { zh: "护镖·加急暗镖", en: "Escort · Urgent Secret Parcel" },
    desc: {
      zh: "总镖头亲托火漆暗镖直送{dest}；途中可能遭遇高手劫镖，平安抵达{dest}当场结算重赏。",
      en: "Deliver a wax-sealed secret parcel to {dest}; repel any ambush for automatic top-tier payout on arrival.",
    },
    silver: [95, 135],
    exp: 165,
    pot: 145,
    affinity: 15,
  },
  {
    id: "recover_wagon",
    tier: 1,
    category: "recover",
    title: { zh: "寻镖·失散商车", en: "Recover · Strayed Escort Wagon" },
    desc: {
      zh: "本局商车被贼人劫入城外临时贼窝；须潜入贼窝击败盗贼，仔细搜索找回“失去的货物”并带回本镖局方能结算。",
      en: "Bandits dragged a strayed wagon to a temporary Bandit Lair. Defeat the bandits, search carefully (`look --search`) for the Lost Cargo, and return it to this agency.",
    },
    silver: [34, 48],
    exp: 65,
    pot: 55,
    affinity: 9,
  },
  {
    id: "recover_crates",
    tier: 2,
    category: "recover",
    title: { zh: "寻镖·被劫镖箱", en: "Recover · Plundered Cargo Crates" },
    desc: {
      zh: "三口红漆镖箱被贼寇藏于城外临时贼窝；打倒窝内盗贼后仔细搜索取回“失去的货物”，带回本镖局交割领赏。",
      en: "Three red cargo crates are hidden in a temporary Bandit Lair. Defeat the bandit boss, run `look --search` to recover the Lost Cargo, and bring it back here.",
    },
    silver: [60, 86],
    exp: 110,
    pot: 95,
    affinity: 12,
  },
  {
    id: "recover_guard",
    tier: 2,
    category: "recover",
    title: { zh: "寻镖·失踪趟子手密匣", en: "Recover · Missing Runner's Dispatch Box" },
    desc: {
      zh: "失踪趟子手的密匣已被贼人劫入城外贼窝；清剿贼窝盗贼后仔细搜索寻获“失去的货物”，携回本镖局结算。",
      en: "A missing runner's box is stashed in a temporary Bandit Lair. Defeat the bandits, search carefully for the Lost Cargo, and return it here.",
    },
    silver: [66, 94],
    exp: 120,
    pot: 105,
    affinity: 13,
  },
  {
    id: "recover_red_cargo",
    tier: 3,
    category: "recover",
    title: { zh: "寻镖·劫案红货追偿", en: "Recover · Stolen High-Value Red Cargo" },
    desc: {
      zh: "价值连城的红货落入城外临时贼窝悍匪之手；斩杀贼首后仔细搜索找回“失去的货物”并带回本镖局，总镖头重赏。",
      en: "High-value stolen cargo is guarded in a temporary Bandit Lair. Slay the bandit chief, search carefully for the Lost Cargo, and return it to this agency.",
    },
    silver: [102, 142],
    exp: 175,
    pot: 155,
    affinity: 15,
  },
];

export const YAMEN_REWARD_POOL = {
  1: ["jinchuang_yao", "ration", "shaoxing_wine", "iron_sword", "iron_saber"],
  2: ["heiyu_duanxu", "fuzhou_tea", "steel_sword", "qingcheng_pine_dagger", "liuye_saber"],
  3: ["tianxiang_gel", "wubao_wine", "xixing_elixir", "qingfeng_sword", "baicao_dan"],
};

export const ESCORT_REWARD_POOL = {
  1: ["ration", "jinchuang_yao", "fuzhou_tea", "shaoxing_wine", "iron_saber"],
  2: ["heiyu_duanxu", "liuye_saber", "steel_sword", "qingfeng_sword", "swift_horse"],
  3: ["tianxiang_gel", "wubao_wine", "baicao_dan", "qinggang_sword", "wanli_fast_saber"],
};

const TIER_BANDIT_STATS = {
  1: { effective_level: 10, hp_max: 110, neili_max: 40, weapon_atk: 8, default_jiali: 2 },
  2: { effective_level: 18, hp_max: 200, neili_max: 80, weapon_atk: 12, default_jiali: 4 },
  3: { effective_level: 26, hp_max: 300, neili_max: 130, weapon_atk: 16, default_jiali: 6 },
};

function hashString32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeSeededRand(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getBoardCycleInfo(save) {
  const totalKe = save?.world?.time?.total_ke ?? START_TOTAL_KE;
  const elapsedDays = Math.floor(Math.max(0, totalKe) / KE_PER_DAY);
  const cycle = Math.floor(elapsedDays / BOARD_REFRESH_DAYS);
  const daysUntilRefresh = BOARD_REFRESH_DAYS - (elapsedDays % BOARD_REFRESH_DAYS);
  return {
    elapsed_days: elapsedDays,
    cycle,
    refresh_period_days: BOARD_REFRESH_DAYS,
    days_until_refresh: daysUntilRefresh,
  };
}

export function ensureBoardState(save) {
  if (!save.world) save.world = {};
  if (!save.world.board_state || typeof save.world.board_state !== "object") {
    save.world.board_state = {
      active: [],
      completed_instances: {},
      completed_count: 0,
    };
  }
  if (!Array.isArray(save.world.board_state.active)) {
    save.world.board_state.active = [];
  }
  if (!save.world.board_state.completed_instances || typeof save.world.board_state.completed_instances !== "object") {
    save.world.board_state.completed_instances = {};
  }
  if (typeof save.world.board_state.completed_count !== "number") {
    save.world.board_state.completed_count = 0;
  }
  if (!save.world.dynamic_npcs || typeof save.world.dynamic_npcs !== "object") {
    save.world.dynamic_npcs = {};
  }
  return save.world.board_state;
}

function getFacilityBoardType(room) {
  if (!room) return null;
  if (room.facility_type === "yamen" || room.facility_type === "escort") {
    return room.facility_type;
  }
  return null;
}

function pickDistinctTemplates(pool, count, rand) {
  const copy = [...pool];
  const picked = [];
  while (picked.length < count && copy.length > 0) {
    const idx = Math.floor(rand() * copy.length);
    picked.push(copy.splice(idx, 1)[0]);
  }
  return picked;
}

function getChiefNpcId(cityKey, boardType) {
  const info = CITY_INFO[cityKey];
  if (!info) return null;
  return boardType === "yamen" ? info.yamen_npc : info.escort_npc;
}

function spawnDynamicBanditNpc(save, { npcId, nameZh, nameEn, roomId, tier, taskId, role }) {
  ensureBoardState(save);
  const stats = TIER_BANDIT_STATS[tier] || TIER_BANDIT_STATS[1];
  const tpl = {
    id: npcId,
    name: { zh: nameZh, en: nameEn },
    room_id: roomId,
    allowed_modes: ["kill"],
    effective_level: stats.effective_level,
    hp_max: stats.hp_max,
    neili_max: stats.neili_max,
    weapon_atk: stats.weapon_atk,
    default_jiali: stats.default_jiali,
    jiali_reserve_neili: 0,
    merchant_items: [],
    voice: {
      zh: role === "lair_bandit"
        ? "凶悍阴鸷的贼窝头目，正守着劫来的镖货，见生人闯入便拔刀相向。"
        : role === "yamen_target"
          ? "官府海捕文书上的通缉要犯，正鬼祟潜伏在此处，察觉官府气息便欲负隅顽抗！"
          : "拦路劫镖的绿林悍匪，挥刀喝止镖车，企图强夺货物！",
      en: role === "lair_bandit"
        ? "A ruthless bandit leader guarding stolen escort cargo inside the hidden lair."
        : role === "yamen_target"
          ? "A wanted fugitive from the local Yamen bounty board, lurking here right now and ready to resist capture!"
          : "A fierce highway bandit blocking the road to hijack the escort shipment!",
    },
    rewards: { exp: 20 * tier, potential: 15 * tier, silver: 5 * tier },
    respawn_shichen: null,
    is_dynamic_board_npc: true,
    board_task_id: taskId,
    board_role: role,
  };
  save.world.dynamic_npcs[npcId] = tpl;
  if (!save.world.npcs) save.world.npcs = {};
  save.world.npcs[npcId] = {
    room_id: roomId,
    alive: true,
    hp: stats.hp_max,
    hp_max: stats.hp_max,
    neili: stats.neili_max,
    neili_max: stats.neili_max,
    affinity: 0,
  };
  return tpl;
}

function cleanupDynamicNpc(save, npcId) {
  if (!npcId) return;
  if (save.world?.dynamic_npcs) delete save.world.dynamic_npcs[npcId];
  if (save.world?.npcs) delete save.world.npcs[npcId];
}

function createBanditLairForTask(save, anchorRoom, task, lang) {
  const scenes = ensureTempScenes(save);
  const suffix = hashString32(task.instance_id).toString(36).slice(0, 6);
  const sceneId = `bandit_lair_${suffix}`;
  const regionId = `scene_${sceneId}`;
  const entryId = `${regionId}_entry`;
  const hideoutId = `${regionId}_hideout`;
  const cityNameZh = CITY_INFO[anchorRoom.region]?.zh ?? "城外";
  const cityNameEn = CITY_INFO[anchorRoom.region]?.en ?? "Outskirts";
  const worldCoord = anchorRoom?.world_coord ?? { x: 0, y: 0 };

  const sceneName = {
    zh: `${cityNameZh}外·临时贼窝`,
    en: `${cityNameEn} Outskirts · Bandit Lair`,
  };

  const rooms = [
    {
      id: entryId,
      region: regionId,
      region_name: sceneName,
      is_temp_scene: true,
      is_board_scene: true,
      scene_id: sceneId,
      board_task_id: task.instance_id,
      anchor_room_id: anchorRoom.id,
      world_coord: worldCoord,
      name: { zh: `${cityNameZh}贼窝·山道暗哨`, en: `${cityNameEn} Bandit Lair · Trail` },
      desc: {
        zh: `藏匿于${cityNameZh}近郊荒林深处的临时贼窝入口，草丛间留有沉重镖车车辙。往南即为匪巢大堂，随时可用 go leave 返回${cityNameZh}镖局。`,
        en: `A hidden trail outside ${cityNameEn} marked by escort-wagon tracks leading south into the Bandit Lair. Use 'go leave' to return.`,
      },
      coord: { x: 0, y: 0 },
      exits: { south: hideoutId },
      can_rest: false,
      rest_cost: 0,
      can_train: false,
      can_refill: false,
    },
    {
      id: hideoutId,
      region: regionId,
      region_name: sceneName,
      is_temp_scene: true,
      is_board_scene: true,
      is_bandit_lair_core: true,
      scene_id: sceneId,
      board_task_id: task.instance_id,
      anchor_room_id: anchorRoom.id,
      world_coord: worldCoord,
      name: { zh: `${cityNameZh}贼窝·匪巢大堂`, en: `${cityNameEn} Bandit Lair · Hideout` },
      desc: {
        zh: `火把摇曳的临时贼窝大堂，墙角堆满杂乱麻袋与木箱。击败看守的盗贼头目后，须使用 look --search 仔细搜索，方能寻出藏匿其中的“失去的货物”。`,
        en: `A torchlit bandit hideout piled with crates and sacks. After defeating the bandit guard, use 'look --search' carefully to locate the Lost Cargo.`,
      },
      coord: { x: 0, y: 1 },
      exits: { north: entryId },
      can_rest: false,
      rest_cost: 0,
      can_train: false,
      can_refill: false,
    },
  ];

  scenes[sceneId] = {
    id: sceneId,
    name: sceneName,
    anchor_room_id: anchorRoom.id,
    entry_room_id: entryId,
    hideout_room_id: hideoutId,
    active: true,
    is_board_scene: true,
    board_task_id: task.instance_id,
    created_at: formatVirtualTime(save.world?.time, lang),
    rooms,
  };

  const banditNpcId = `lair_bandit_${suffix}`;
  const banditNames = {
    1: { zh: "贼窝小头目", en: "Bandit Lair Lieutenant" },
    2: { zh: "劫镖山贼首领", en: "Bandit Lair Chief" },
    3: { zh: "黑道夺镖巨寇", en: "Notorious Cargo Raider Boss" },
  };
  const bName = banditNames[task.tier] || banditNames[1];
  spawnDynamicBanditNpc(save, {
    npcId: banditNpcId,
    nameZh: bName.zh,
    nameEn: bName.en,
    roomId: hideoutId,
    tier: task.tier,
    taskId: task.instance_id,
    role: "lair_bandit",
  });

  return {
    lair_scene_id: sceneId,
    lair_entry_room_id: entryId,
    lair_hideout_room_id: hideoutId,
    bandit_npc_id: banditNpcId,
    lost_cargo_item_id: `lost_cargo_${suffix}`,
  };
}

function cleanupBanditLairForTask(save, task) {
  if (!task) return false;
  let removedScene = false;
  if (task.lair_scene_id && save.world?.temp_scenes?.[task.lair_scene_id]) {
    const sc = save.world.temp_scenes[task.lair_scene_id];
    const roomIds = new Set((sc.rooms || []).map((r) => r.id));
    if (roomIds.has(save.player.room_id) && sc.anchor_room_id) {
      save.player.room_id = sc.anchor_room_id;
    }
    delete save.world.temp_scenes[task.lair_scene_id];
    removedScene = true;
  }
  if (task.bandit_npc_id) {
    cleanupDynamicNpc(save, task.bandit_npc_id);
  }
  if (task.lost_cargo_item_id) {
    if (hasInvItem(save.player, task.lost_cargo_item_id)) {
      removeInvItem(save.player, task.lost_cargo_item_id, 1);
    }
    if (save.story_db?.custom_items?.[task.lost_cargo_item_id]) {
      delete save.story_db.custom_items[task.lost_cargo_item_id];
    }
  }
  return removedScene;
}

export function generateBoardTasksForRoom(save, room, lang = "zh") {
  const boardType = getFacilityBoardType(room);
  if (!boardType) return null;

  const cycleInfo = getBoardCycleInfo(save);
  const saveSeed = String(save?.meta?.rng_seed ?? save?.meta?.created_at ?? "llmd-default");
  const seed = hashString32(`${saveSeed}|${room.id}|${boardType}|cycle:${cycleInfo.cycle}`);
  const rand = makeSeededRand(seed);

  const pool = boardType === "yamen" ? YAMEN_TASK_POOL : ESCORT_TASK_POOL;
  const rewardPool = boardType === "yamen" ? YAMEN_REWARD_POOL : ESCORT_REWARD_POOL;
  const chosen = pickDistinctTemplates(pool, BOARD_TASKS_PER_CYCLE, rand);
  const state = ensureBoardState(save);
  const cityKey = room.region;
  const cityName = CITY_INFO[cityKey]?.[lang] ?? CITY_INFO[cityKey]?.zh ?? cityKey;
  const otherCities = CITY_KEYS.filter((c) => c !== cityKey);
  const chiefNpcId = getChiefNpcId(cityKey, boardType);

  const tasks = chosen.map((tpl) => {
    const [minS, maxS] = tpl.silver;
    const silverReward = minS + Math.floor(rand() * (maxS - minS + 1));
    const destKey =
      tpl.category === "escort" && otherCities.length > 0
        ? otherCities[Math.floor(rand() * otherCities.length)]
        : cityKey;
    const destName = CITY_INFO[destKey]?.[lang] ?? CITY_INFO[destKey]?.zh ?? destKey;
    const instanceId = `${room.id}_c${cycleInfo.cycle}_${tpl.id}`;
    const isActive = state.active.some((t) => t.instance_id === instanceId);
    const isCompleted = Boolean(state.completed_instances[instanceId]);

    const rawDesc = tpl.desc[lang] ?? tpl.desc.zh;
    const formattedDesc = rawDesc.replace(/\{dest\}/g, destName).replace(/\{city\}/g, cityName);
    const tierPool = rewardPool[tpl.tier] || rewardPool[1];

    return {
      task_id: instanceId,
      template_id: tpl.id,
      board_type: boardType,
      category: tpl.category,
      tier: tpl.tier,
      title: tpl.title[lang] ?? tpl.title.zh,
      desc: formattedDesc,
      local_only_city: boardType === "yamen",
      target_city: destKey,
      target_city_name: destName,
      silver_reward: silverReward,
      exp_reward: tpl.exp,
      pot_reward: tpl.pot,
      affinity_reward: tpl.affinity,
      chief_npc_id: chiefNpcId,
      bonus_item_pool: tierPool,
      status: isCompleted ? "completed" : isActive ? "accepted" : "available",
    };
  });

  return {
    room_id: room.id,
    room_name: room.name?.[lang] ?? room.name?.zh ?? room.id,
    board_type: boardType,
    board_name:
      boardType === "yamen"
        ? lang === "en"
          ? "Yamen Bounty Noticeboard"
          : "衙门悬赏告示"
        : lang === "en"
          ? "Escort Agency Commission Board"
          : "镖局镖务榜",
    chief_npc_id: chiefNpcId,
    ...cycleInfo,
    tasks,
  };
}

export function getBoardSummaryForRoom(save, room, lang = "zh") {
  const view = generateBoardTasksForRoom(save, room, lang);
  if (!view) return null;
  return {
    board_type: view.board_type,
    board_name: view.board_name,
    cycle: view.cycle,
    days_until_refresh: view.days_until_refresh,
    chief_npc_id: view.chief_npc_id,
    tasks: view.tasks.map((t) => ({
      task_id: t.task_id,
      category: t.category,
      tier: t.tier,
      title: t.title,
      target_city_name: t.target_city_name,
      silver_reward: t.silver_reward,
      status: t.status,
    })),
  };
}

function settleBoardTaskRewards(save, task, room, rng, worldData, lang = "zh") {
  const state = ensureBoardState(save);
  const idx = state.active.findIndex((t) => t.instance_id === task.instance_id);
  if (idx !== -1) {
    state.active.splice(idx, 1);
  }
  state.completed_instances[task.instance_id] = true;
  state.completed_count += 1;

  // Cleanup recover lair & lost cargo or escort ambush NPC
  let lairClosed = false;
  if (task.category === "recover") {
    lairClosed = cleanupBanditLairForTask(save, task);
  }
  if (task.ambush_npc_id) {
    cleanupDynamicNpc(save, task.ambush_npc_id);
  }
  if (task.bounty_npc_id) {
    cleanupDynamicNpc(save, task.bounty_npc_id);
  }

  // Grant silver, exp, potential
  save.player.silver = (save.player.silver ?? 0) + task.silver_reward;
  save.player.exp = (save.player.exp ?? 0) + task.exp_reward;
  save.player.potential = (save.player.potential ?? 0) + task.pot_reward;

  // Grant affinity to issuing chief NPC
  const chiefNpcId = task.chief_npc_id || getChiefNpcId(task.city_id, task.board_type);
  let affinityDelta = 0;
  if (chiefNpcId && save.world.npcs?.[chiefNpcId]) {
    save.world.npcs[chiefNpcId].affinity = Math.min(
      100,
      (save.world.npcs[chiefNpcId].affinity ?? 0) + task.affinity_reward
    );
    affinityDelta = task.affinity_reward;
  }

  // Draw a bonus item from the tier's reward pool
  const pool =
    Array.isArray(task.bonus_item_pool) && task.bonus_item_pool.length > 0
      ? task.bonus_item_pool
      : task.board_type === "yamen"
        ? YAMEN_REWARD_POOL[1]
        : ESCORT_REWARD_POOL[1];
  const validPool = pool.filter((itemId) => Boolean(worldData.itemsById?.[itemId]));
  let bonusItem = null;
  if (validPool.length > 0) {
    const pickIdx =
      rng && typeof rng.int === "function"
        ? rng.int(0, validPool.length - 1)
        : Math.floor(Math.random() * validPool.length);
    const chosenItemId = validPool[pickIdx];
    addInvItem(save.player, chosenItemId, 1);
    const tpl = worldData.itemsById[chosenItemId];
    bonusItem = {
      id: chosenItemId,
      name: tpl?.name?.[lang] ?? tpl?.name?.zh ?? chosenItemId,
      qty: 1,
    };
  }

  return {
    completed_task: {
      task_id: task.instance_id,
      title: task.title,
      board_type: task.board_type,
      category: task.category,
      tier: task.tier,
      lair_closed: lairClosed,
    },
    rewards: {
      silver: task.silver_reward,
      exp: task.exp_reward,
      potential: task.pot_reward,
      chief_npc_id: chiefNpcId,
      affinity_delta: affinityDelta,
      bonus_item: bonusItem,
    },
    completed_count: state.completed_count,
  };
}

export function acceptBoardTask(save, room, taskId, rng, lang = "zh") {
  const view = generateBoardTasksForRoom(save, room, lang);
  if (!view) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "There is no bounty noticeboard or escort board in this room.",
      "Visit a city Yamen (衙门) or Escort Agency (镖局) first, then run: story board list"
    );
  }
  const state = ensureBoardState(save);
  const cleanId = String(taskId || "").trim();
  const target = view.tasks.find((t) => t.task_id === cleanId || t.template_id === cleanId);
  if (!target) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Board task '${cleanId}' is not posted on this board for the current 7-day cycle.`,
      "Run `story board list` to see available task_id values."
    );
  }
  if (target.status === "completed") {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `Task '${target.task_id}' has already been completed this cycle.`,
      `Wait ${view.days_until_refresh} day(s) for the next 7-day refresh or pick another task.`
    );
  }
  if (target.status === "accepted") {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `Task '${target.task_id}' is already in your active board tasks.`,
      `Run \`story board list\` to check progress.`
    );
  }
  if (state.active.length >= MAX_ACTIVE_BOARD_TASKS) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `You already have ${MAX_ACTIVE_BOARD_TASKS} active board tasks (maximum reached).`,
      "Complete or abandon an active task with `story board complete|abandon <task_id>`."
    );
  }

  const record = {
    instance_id: target.task_id,
    template_id: target.template_id,
    board_type: target.board_type,
    category: target.category,
    tier: target.tier,
    room_id: room.id,
    city_id: room.region,
    chief_npc_id: target.chief_npc_id,
    cycle: view.cycle,
    title: target.title,
    desc: target.desc,
    target_city: target.target_city,
    target_city_name: target.target_city_name,
    silver_reward: target.silver_reward,
    exp_reward: target.exp_reward,
    pot_reward: target.pot_reward,
    affinity_reward: target.affinity_reward,
    bonus_item_pool: target.bonus_item_pool,
    accepted_day: view.elapsed_days,
  };

  let extra = {};
  if (record.category === "recover") {
    const lair = createBanditLairForTask(save, room, record, lang);
    Object.assign(record, lair, {
      bandit_defeated: false,
      cargo_found: false,
    });
    extra = {
      lair_created: true,
      lair_scene_id: lair.lair_scene_id,
      lair_entry_room_id: lair.lair_entry_room_id,
      lair_hideout_room_id: lair.lair_hideout_room_id,
      bandit_npc_id: lair.bandit_npc_id,
      stop_and_await_player: true,
      gm_pacing:
        lang === "en"
          ? `STOP HERE and hand control back to the player! Describe taking the commission and the rumor of the Bandit Lair outside town. Do NOT auto-enter (${lair.lair_scene_id}), auto-fight, or auto-search until the player chooses to.`
          : `【立刻停步交还玩家】已接下寻镖委托并生成城外临时贼窝（${lair.lair_scene_id}）。请先向玩家交代接镖情景与贼窝线索，等玩家亲自决定是否动身前往！严禁在本回合替玩家自动进贼窝、战斗或搜索！`,
      reference_commands: { enter_lair: `story scene enter ${lair.lair_scene_id}`, stealth_bypass: `check --skill dodge --target ${lair.bandit_npc_id} --tactic stealth`, leave_lair: "go leave" },
    };
  } else if (record.category === "escort") {
    const roll = rng && typeof rng.next === "function" ? rng.next() : Math.random();
    record.has_ambush = roll < 0.5;
    record.ambush_triggered = false;
    record.ambush_defeated = false;
    record.ambush_npc_id = null;
    extra = {
      escort_target_city: record.target_city,
      escort_target_city_name: record.target_city_name,
      stop_and_await_player: true,
      gm_pacing:
        lang === "en"
          ? `STOP HERE and hand control back to the player! Describe accepting the escort to ${record.target_city_name}. Do NOT auto-travel until the player says to depart.`
          : `【立刻停步交还玩家】已接下前往${record.target_city_name}的护镖委托。请先描写起镖准备并等玩家决定何时出发与走哪条路，严禁替玩家自动赶路！`,
    };
  } else {
    const meta = YAMEN_TARGET_META[record.template_id] || {
      spot: "hideout",
      must_kill: false,
      zh: "本城通缉要犯",
      en: "Wanted Local Fugitive",
    };
    const citySpots = CITY_BOUNTY_ROOMS[record.city_id] || {};
    const targetRoomId = citySpots[meta.spot] || citySpots.hideout || room.id;
    const suffix = hashString32(record.instance_id).toString(36).slice(0, 6);
    const bountyNpcId = `yamen_target_${suffix}`;
    spawnDynamicBanditNpc(save, {
      npcId: bountyNpcId,
      nameZh: meta.zh,
      nameEn: meta.en,
      roomId: targetRoomId,
      tier: record.tier,
      taskId: record.instance_id,
      role: "yamen_target",
    });
    record.bounty_npc_id = bountyNpcId;
    record.bounty_room_id = targetRoomId;
    record.bounty_defeated = false;
    record.bounty_bypassed = false;
    record.must_kill = Boolean(meta.must_kill);
    extra = {
      local_only_city: true,
      bounty_npc_id: bountyNpcId,
      bounty_npc_name: lang === "en" ? meta.en : meta.zh,
      bounty_room_id: targetRoomId,
      must_kill: Boolean(meta.must_kill),
      target_present_now: true,
      stop_and_await_player: true,
      reference_commands: {
        engage: `fight ${bountyNpcId} --mode kill`,
        ...(meta.must_kill ? {} : { stealth_capture: `check --skill dodge --target ${bountyNpcId} --tactic stealth` }),
      },
      gm_pacing:
        lang === "en"
          ? `STOP HERE and hand control back to the player! The wanted target (${meta.en}, ${bountyNpcId}) is ALREADY lurking at ${targetRoomId} right now (do NOT tell the player they must wait until night!). Describe the bounty notice and clue pointing toward ${targetRoomId}, and wait for the player's next move.`
          : `【立刻停步交还玩家】已揭下${record.target_city_name}本城悬赏！目标「${meta.zh}」（${bountyNpcId}）已即刻潜伏在本城 ${targetRoomId}（全天候在场，严禁编造“必须等到深夜才出现”导致玩家空等）。请先描写榜文与线索，交还控制权，严禁替玩家赶路或办案！`,
    };
  }

  state.active.push(record);
  return { task: record, active_count: state.active.length, ...extra };
}

export function completeBoardTask(save, room, taskId, rng, worldData, lang = "zh") {
  const state = ensureBoardState(save);
  const cleanId = String(taskId || "").trim();
  const task = state.active.find((t) => t.instance_id === cleanId || t.template_id === cleanId);
  if (!task) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `No active board task matching '${cleanId}'.`,
      "Run `story board list` to check your active board tasks."
    );
  }

  // Rule 1: Yamen bounty occurs ONLY in its own city & settles directly anywhere in that city
  if (task.board_type === "yamen") {
    if (room?.region !== task.city_id) {
      const cityName = CITY_INFO[task.city_id]?.[lang] ?? task.city_id;
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `This Yamen bounty belongs strictly to ${cityName}; you must be inside ${cityName} to settle it.`,
        `Return to ${cityName} and run: story board complete ${task.instance_id}`
      );
    }
    if (task.bounty_npc_id && !task.bounty_defeated && !task.bounty_bypassed) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `The wanted target (${task.bounty_npc_id}) is still at large in ${task.bounty_room_id}!`,
        `Track down ${task.bounty_npc_id} at ${task.bounty_room_id} and defeat them (or use --tactic stealth if non-lethal).`
      );
    }
    return settleBoardTaskRewards(save, task, room, rng, worldData, lang);
  }

  // Rule 2: Escort Agency Recover Lost Cargo -> must defeat lair bandit, search for Lost Cargo, and return to issuing Escort Agency
  if (task.category === "recover") {
    if (!task.bandit_defeated && !task.bandit_bypassed) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "You have neither defeated nor slipped past the bandit guard in the temporary Bandit Lair yet.",
        `Enter the Bandit Lair via 'story scene enter ${task.lair_scene_id}', then defeat ${task.bandit_npc_id} or slip past with 'check --skill dodge --target ${task.bandit_npc_id} --tactic stealth'.`
      );
    }
    if (!task.cargo_found || !hasInvItem(save.player, task.lost_cargo_item_id)) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "You do not have the Lost Cargo (失去的货物) yet. Search the cleared Bandit Lair carefully first.",
        `Inside ${task.lair_hideout_room_id}, run 'look --search' to recover the Lost Cargo.`
      );
    }
    if (room?.id !== task.room_id) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You must carry the Lost Cargo back to the issuing Escort Agency (${task.room_id}) to complete this task.`,
        `Return to ${task.room_id} and run: story board complete ${task.instance_id}`
      );
    }
    return settleBoardTaskRewards(save, task, room, rng, worldData, lang);
  }

  // Rule 3: Escort Agency Delivery -> must reach target city and repel ambush (if any)
  if (task.category === "escort") {
    if (room?.region !== task.target_city) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `You have not reached the escort destination (${task.target_city_name}) yet.`,
        `Travel to ${task.target_city} (go travel ${task.target_city}) to deliver the cargo.`
      );
    }
    if (task.has_ambush && !task.ambush_defeated && !task.ambush_bypassed) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "Escort ambush bandits have neither been defeated nor evaded yet!",
        `Defeat ${task.ambush_npc_id} or evade them with 'check --skill dodge --target ${task.ambush_npc_id} --tactic stealth'.`
      );
    }
    return settleBoardTaskRewards(save, task, room, rng, worldData, lang);
  }

  return settleBoardTaskRewards(save, task, room, rng, worldData, lang);
}

export function abandonBoardTask(save, taskId) {
  const state = ensureBoardState(save);
  const cleanId = String(taskId || "").trim();
  const idx = state.active.findIndex((t) => t.instance_id === cleanId || t.template_id === cleanId);
  if (idx === -1) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `No active board task matching '${cleanId}'.`,
      "Run `story board list` to check your active board tasks."
    );
  }
  const [removed] = state.active.splice(idx, 1);
  if (removed.category === "recover") {
    cleanupBanditLairForTask(save, removed);
  }
  if (removed.ambush_npc_id) {
    cleanupDynamicNpc(save, removed.ambush_npc_id);
  }
  if (removed.bounty_npc_id) {
    cleanupDynamicNpc(save, removed.bounty_npc_id);
  }
  return { abandoned_task_id: removed.instance_id, title: removed.title };
}

/**
 * Called by fight.js when the player defeats an NPC in kill mode.
 * Handles:
 *  - Bandit Lair bandit defeated -> prompts player to run `look --search` for Lost Cargo
 *  - Escort Ambush bandit defeated -> immediately settles the escort delivery reward!
 */
export function onBoardCombatVictory(save, npcTpl, worldData, rng, lang = "zh") {
  if (!npcTpl?.is_dynamic_board_npc || !npcTpl.board_task_id) {
    return { events: [], board_escort_completed: null };
  }
  const state = ensureBoardState(save);
  const task = state.active.find((t) => t.instance_id === npcTpl.board_task_id);
  if (!task) {
    return { events: [], board_escort_completed: null };
  }

  const events = [];
  let boardEscortCompleted = null;

  if (npcTpl.board_role === "lair_bandit" && task.category === "recover") {
    task.bandit_defeated = true;
    events.push({
      type: "BOARD_LAIR_CLEARED",
      task_id: task.instance_id,
      action_hint: "look --search",
      stop_and_await_player: true,
      detail:
        lang === "en"
          ? "The Bandit Lair guards have been defeated! Inform the player that they can carefully search the hideout (look --search) for the Lost Cargo, and WAIT for the player's input."
          : "贼窝盗贼已伏诛！请向玩家提示此处可仔细搜索以寻找“失去的货物”，然后停步等待玩家亲自下令搜索，勿代为执行。",
    });
  } else if (npcTpl.board_role === "yamen_target" && task.board_type === "yamen") {
    task.bounty_defeated = true;
    const room = worldData.roomsById?.[save.player.room_id];
    const settled = settleBoardTaskRewards(save, task, room, rng, worldData, lang);
    events.push({
      type: "BOARD_YAMEN_COMPLETED",
      task_id: task.instance_id,
      bounty_npc_id: npcTpl.id,
      rewards: settled.rewards,
      detail:
        lang === "en"
          ? `Bounty target ${npcTpl.name.en ?? npcTpl.name.zh} apprehended! Local Yamen bounty "${task.title}" settled immediately (+${settled.rewards.silver} silver).`
          : `要犯「${npcTpl.name.zh}」已伏诛！本城悬赏「${task.title}」当场直接结算赏银 +${settled.rewards.silver} 两！`,
    });
  } else if (npcTpl.board_role === "escort_ambush" && task.category === "escort") {
    task.ambush_defeated = true;
    const room = worldData.roomsById?.[save.player.room_id];
    boardEscortCompleted = settleBoardTaskRewards(save, task, room, rng, worldData, lang);
    events.push({
      type: "BOARD_ESCORT_COMPLETED",
      task_id: task.instance_id,
      ambush_repelled: true,
      rewards: boardEscortCompleted.rewards,
      detail:
        lang === "en"
          ? `You repelled the hijackers and safely delivered "${task.title}" to ${task.target_city_name}! Rewards settled (+${boardEscortCompleted.rewards.silver} silver).`
          : `你击退劫镖匪徒，将「${task.title}」平安运抵${task.target_city_name}！已当场结算赏银 +${boardEscortCompleted.rewards.silver} 两。`,
    });
  }

  return { events, board_escort_completed: boardEscortCompleted };
}

/**
 * Called by check.js when the player succeeds on a contested stealth check (--tactic stealth)
 * against a dynamic board NPC. Unlocks non-lethal completion for recover/escort tasks.
 */
export function onBoardStealthSuccess(save, npcTpl, worldData, rng, lang = "zh") {
  if (!npcTpl?.is_dynamic_board_npc || !npcTpl.board_task_id) {
    return { events: [], board_escort_completed: null, board_lair_bypassed: false };
  }
  const state = ensureBoardState(save);
  const task = state.active.find((t) => t.instance_id === npcTpl.board_task_id);
  if (!task) {
    return { events: [], board_escort_completed: null, board_lair_bypassed: false };
  }

  const events = [];
  let boardEscortCompleted = null;
  let boardLairBypassed = false;

  if (npcTpl.board_role === "lair_bandit" && task.category === "recover") {
    task.bandit_bypassed = true;
    boardLairBypassed = true;
    events.push({
      type: "BOARD_LAIR_STEALTH_BYPASSED",
      task_id: task.instance_id,
      npc_id: npcTpl.id,
      action_hint: "look --search",
      stop_and_await_player: true,
      detail:
        lang === "en"
          ? "You slipped past the bandit guard completely undetected! Inform the player they can now quietly search for the Lost Cargo (look --search) without fighting, and WAIT for the player's next command."
          : "你凭借高超身法悄无声息地避开了贼窝看守！请告知玩家现已可趁其不备仔细搜索并窃取“失去的货物”（look --search），然后停步等待玩家下达下一步指令。",
    });
  } else if (npcTpl.board_role === "yamen_target" && task.board_type === "yamen") {
    if (task.must_kill) {
      events.push({
        type: "BOARD_YAMEN_MUST_KILL",
        task_id: task.instance_id,
        npc_id: npcTpl.id,
        stop_and_await_player: true,
        detail:
          lang === "en"
            ? `You slipped past ${npcTpl.name.en ?? npcTpl.name.zh}, but this bounty explicitly requires defeating them in combat.`
            : `你虽悄然避开了「${npcTpl.name.zh}」，但此悬赏明令须正面剿除首恶，仍须出手将其拿下。`,
      });
    } else {
      task.bounty_bypassed = true;
      const room = worldData.roomsById?.[save.player.room_id];
      const settled = settleBoardTaskRewards(save, task, room, rng, worldData, lang);
      events.push({
        type: "BOARD_YAMEN_COMPLETED",
        task_id: task.instance_id,
        bounty_npc_id: npcTpl.id,
        stealth_resolved: true,
        rewards: settled.rewards,
        detail:
          lang === "en"
            ? `You outmaneuvered and subdued ${npcTpl.name.en ?? npcTpl.name.zh} without bloodshed! Local Yamen bounty "${task.title}" settled immediately (+${settled.rewards.silver} silver).`
            : `你凭高超身法悄无声息制伏/起赃，顺利拿下「${npcTpl.name.zh}」！本城悬赏「${task.title}」当场结算赏银 +${settled.rewards.silver} 两！`,
      });
    }
  } else if (npcTpl.board_role === "escort_ambush" && task.category === "escort") {
    task.ambush_bypassed = true;
    const room = worldData.roomsById?.[save.player.room_id];
    boardEscortCompleted = settleBoardTaskRewards(save, task, room, rng, worldData, lang);
    events.push({
      type: "BOARD_ESCORT_COMPLETED",
      task_id: task.instance_id,
      ambush_repelled: false,
      ambush_bypassed: true,
      rewards: boardEscortCompleted.rewards,
      detail:
        lang === "en"
          ? `You outmaneuvered the hijackers without a fight and safely delivered "${task.title}" to ${task.target_city_name}! Rewards settled (+${boardEscortCompleted.rewards.silver} silver).`
          : `你凭身法巧妙甩脱劫镖匪徒，将「${task.title}」毫发无损运抵${task.target_city_name}！已当场结算赏银 +${boardEscortCompleted.rewards.silver} 两。`,
    });
  }

  return { events, board_escort_completed: boardEscortCompleted, board_lair_bypassed: boardLairBypassed };
}


/**
 * Called by explore.js handleRoomSearch (`look --search`).
 * Inside a recover task's Bandit Lair, grants "失去的货物" ONLY after the bandit is defeated.
 */
export function handleBoardRoomSearch(save, room, lang = "zh") {
  if (!room?.is_board_scene || !room.board_task_id) return null;
  const state = ensureBoardState(save);
  const task = state.active.find((t) => t.instance_id === room.board_task_id && t.category === "recover");
  if (!task) return null;

  if (!task.bandit_defeated && !task.bandit_bypassed) {
    return {
      blocked: true,
      narrative:
        lang === "en"
          ? `Bandits are still guarding this hideout! Defeat ${task.bandit_npc_id} or slip past them with 'check --skill dodge --target ${task.bandit_npc_id} --tactic stealth' before searching for the Lost Cargo.`
          : `贼窝内仍有盗贼把守，难以直接翻找！可正面击败盗贼头目，或凭轻功潜入（check --skill dodge --target ${task.bandit_npc_id} --tactic stealth）避开看守后再搜寻“失去的货物”。`,
    };
  }

  if (task.cargo_found && hasInvItem(save.player, task.lost_cargo_item_id)) {
    return {
      already_found: true,
      narrative:
        lang === "en"
          ? `You already recovered the Lost Cargo. Return to ${task.room_id} and run 'story board complete ${task.instance_id}'.`
          : `你已寻获“失去的货物”，请携回镖局（${task.room_id}）执行 \`story board complete ${task.instance_id}\` 结算奖励。`,
    };
  }

  const db = ensureStoryDb(save);
  const itemId = task.lost_cargo_item_id;
  db.custom_items[itemId] = {
    id: itemId,
    name: { zh: "失去的货物", en: "Lost Cargo" },
    type: "quest",
    is_quest_item: true,
    undroppable: true,
    desc: {
      zh: `在临时贼窝中仔细搜出的「${task.title}」失窃镖货，带回发镖镖局即可结算赏银并撤销贼窝。`,
      en: `The recovered Lost Cargo for "${task.title}". Carry it back to the issuing Escort Agency to claim your reward.`,
    },
  };
  addInvItem(save.player, itemId, 1);
  task.cargo_found = true;

  return {
    found_cargo: true,
    task_id: task.instance_id,
    item_id: itemId,
    item_name: lang === "en" ? "Lost Cargo" : "失去的货物",
    return_room_id: task.room_id,
    stealth_recovered: Boolean(task.bandit_bypassed && !task.bandit_defeated),
    narrative:
      task.bandit_bypassed && !task.bandit_defeated
        ? (lang === "en"
            ? `Slipping silently past the oblivious guard, you locate and steal back the Lost Cargo! Carry it back to ${task.room_id} to complete the task.`
            : `你趁贼窝看守毫无察觉，悄无声息地翻出并顺走了“失去的货物”！请带着它悄然撤离并返回原镖局（${task.room_id}）交割结算。`)
        : (lang === "en"
            ? `After searching every crate and hidden corner of the Bandit Lair, you recover the Lost Cargo! Carry it back to ${task.room_id} to complete the task and clear the lair.`
            : `你在贼窝杂物与暗格间仔细翻查，终于寻获被劫的“失去的货物”！请带着它返回原镖局（${task.room_id}）交割结算。`),
  };
}

/**
 * Called when the player arrives at a destination city (go travel / go fly / go <dir>).
 * Handles Rule 3: Escort delivery random ambush vs. peaceful automatic reward settlement on arrival.
 */
export function onEscortArriveCity(save, destRoom, worldData, rng, lang = "zh") {
  if (!destRoom?.region) return { events: [], completed: [], ambushes: [] };
  const state = ensureBoardState(save);
  const matching = state.active.filter(
    (t) => t.category === "escort" && t.target_city === destRoom.region
  );
  if (matching.length === 0) return { events: [], completed: [], ambushes: [] };

  const events = [];
  const completed = [];
  const ambushes = [];

  for (const task of matching) {
    if (!task.has_ambush || task.ambush_defeated || task.ambush_bypassed) {
      // Safe delivery -> settle rewards immediately on arrival!
      const res = settleBoardTaskRewards(save, task, destRoom, rng, worldData, lang);
      completed.push(res);
      events.push({
        type: "BOARD_ESCORT_COMPLETED",
        task_id: task.instance_id,
        ambush_repelled: Boolean(task.has_ambush),
        rewards: res.rewards,
        detail:
          lang === "en"
            ? `Safe delivery! "${task.title}" reached ${task.target_city_name} without incident. Rewards settled automatically (+${res.rewards.silver} silver).`
            : `一路平安！你将「${task.title}」顺利运抵${task.target_city_name}，目的地当场结算赏银 +${res.rewards.silver} 两！`,
      });
    } else if (!task.ambush_triggered) {
      // Ambush triggered! Spawn hijacker NPC in arrival room
      const suffix = hashString32(task.instance_id).toString(36).slice(0, 6);
      const ambushNpcId = `escort_ambush_${suffix}`;
      const ambushNames = {
        1: { zh: "拦路劫镖毛贼", en: "Highway Cargo Thief" },
        2: { zh: "绿林劫镖悍匪", en: "Greenwood Escort Raider" },
        3: { zh: "黑道夺镖煞星", en: "Notorious Escort Hijacker" },
      };
      const aName = ambushNames[task.tier] || ambushNames[1];
      spawnDynamicBanditNpc(save, {
        npcId: ambushNpcId,
        nameZh: aName.zh,
        nameEn: aName.en,
        roomId: destRoom.id,
        tier: task.tier,
        taskId: task.instance_id,
        role: "escort_ambush",
      });
      task.ambush_triggered = true;
      task.ambush_npc_id = ambushNpcId;

      const ambushInfo = {
        task_id: task.instance_id,
        title: task.title,
        ambush_npc_id: ambushNpcId,
        ambush_npc_name: lang === "en" ? aName.en : aName.zh,
        room_id: destRoom.id,
      };
      ambushes.push(ambushInfo);
      events.push({
        type: "BOARD_ESCORT_AMBUSH",
        ...ambushInfo,
        action_hint: `fight ${ambushNpcId} --mode kill`,
        detail:
          lang === "en"
            ? `Ambush! ${aName.en} (${ambushNpcId}) leaps out to hijack "${task.title}"! Defeat them to deliver the cargo and settle rewards.`
            : `不好，有劫镖！${aName.zh}（${ambushNpcId}）半路杀出欲夺「${task.title}」！请击退劫匪（fight ${ambushNpcId} --mode kill），战胜后即刻结算运镖奖励。`,
      });
    }
  }

  return { events, completed, ambushes };
}
