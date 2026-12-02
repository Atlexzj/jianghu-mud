import { ERROR_CODES, SoftError } from "./errors.js";
import { addInvItem } from "./inventory.js";
import { SECTS } from "./sects.js";
import { isShushanImmortal } from "./shushan.js";
import { KE_PER_DAY, START_TOTAL_KE } from "./time.js";

export const SECT_MISSION_OUTER_SKILL_MIN_LEVEL = 15;
export const SECT_MISSION_REFRESH_DAYS = 7;
export const SECT_MISSIONS_PER_CYCLE = 3;

const TARGET_CITIES = [
  { id: "fuzhou", zh: "福州", en: "Fuzhou" },
  { id: "hengyang", zh: "衡阳", en: "Hengyang" },
  { id: "luoyang", zh: "洛阳", en: "Luoyang" },
  { id: "meizhuang", zh: "杭州", en: "Hangzhou" },
];

const SECT_ARCHETYPE = {
  huashan: "righteous",
  hengshan: "righteous",
  shaolin: "righteous",
  wudang: "righteous",
  beiyue_hengshan: "righteous",
  taishan: "righteous",
  gaibang: "beggar",
  sunmoon: "unorthodox",
  wudu: "unorthodox",
  songshan: "unorthodox",
  qingcheng: "unorthodox",
};

const MISSION_POOLS = {
  righteous: [
    {
      id: "sect_envoy_letter",
      tier: 1,
      title: { zh: "历练·盟派传书", en: "Trial · Deliver Sect Dispatch" },
      desc: {
        zh: "奉师门之命携密信前往{dest}联络正道同道，沿途须防宵小窥伺，切莫有失师门体面。",
        en: "Carry a sealed sect letter to allied righteous elders in {dest}, guarding it along the road.",
      },
      contribution: 38,
      silver: [30, 48],
      exp: 85,
      pot: 75,
      sect_affinity: 8,
    },
    {
      id: "sect_slay_bandits",
      tier: 1,
      title: { zh: "历练·下山除暴", en: "Trial · Vanquish Local Brigands" },
      desc: {
        zh: "{dest}一带近来恶匪横行，师门命你下山行侠仗义、清剿贼众，以扬本门清名。",
        en: "Brigands terrorize the roads near {dest}; travel there to restore order and uphold sect honor.",
      },
      contribution: 42,
      silver: [36, 54],
      exp: 95,
      pot: 85,
      sect_affinity: 9,
    },
    {
      id: "sect_escort_junior",
      tier: 2,
      title: { zh: "历练·护送同门", en: "Trial · Escort Fellow Disciple" },
      desc: {
        zh: "护送一名负伤同门平安抵达{dest}医馆休养，沿途若有强敌拦路须全力周旋。",
        en: "Safely escort an injured sect brother to {dest}, defending against any hostile interference.",
      },
      contribution: 52,
      silver: [48, 70],
      exp: 120,
      pot: 105,
      sect_affinity: 11,
    },
    {
      id: "sect_probe_cult",
      tier: 2,
      title: { zh: "历练·查探魔教异动", en: "Trial · Investigate Cult Activity" },
      desc: {
        zh: "传闻日月神教与黑道人物在{dest}秘密集结，前往暗中查探虚实并回报师门。",
        en: "Unorthodox operatives are rumored to gather in {dest}; investigate covertly and report back.",
      },
      contribution: 58,
      silver: [54, 78],
      exp: 135,
      pot: 120,
      sect_affinity: 12,
    },
    {
      id: "sect_recover_manual",
      tier: 3,
      title: { zh: "历练·寻访失传残卷", en: "Trial · Recover Lost Sect Scroll" },
      desc: {
        zh: "本门一页先辈武学残卷流落{dest}江湖黑市，须设法寻回免落奸人之手。",
        en: "A lost page of ancestral sect notes surfaced in {dest}; recover it before rivals claim it.",
      },
      contribution: 72,
      silver: [72, 98],
      exp: 170,
      pot: 150,
      sect_affinity: 15,
    },
    {
      id: "sect_mediate_feud",
      tier: 2,
      title: { zh: "历练·调解江湖纷争", en: "Trial · Mediate Jianghu Dispute" },
      desc: {
        zh: "{dest}数家武林世家因旧怨剑拔弩张，代表师门前往斡旋化解干戈。",
        en: "Martial clans in {dest} stand on the brink of bloodshed; represent your sect to broker peace.",
      },
      contribution: 50,
      silver: [45, 68],
      exp: 115,
      pot: 100,
      sect_affinity: 10,
    },
  ],
  beggar: [
    {
      id: "beggar_branch_liaison",
      tier: 1,
      title: { zh: "历练·联络分舵", en: "Trial · Contact Local Branch" },
      desc: {
        zh: "奉帮主之命前往{dest}联络当地丐帮分舵，核对江湖暗记与最新风声。",
        en: "Meet the Beggar Sect branch in {dest} to exchange secret ciphers and fresh Jianghu news.",
      },
      contribution: 38,
      silver: [28, 46],
      exp: 85,
      pot: 75,
      sect_affinity: 8,
    },
    {
      id: "beggar_expose_bully",
      tier: 1,
      title: { zh: "历练·暗查豪强恶霸", en: "Trial · Expose Corrupt Tycoon" },
      desc: {
        zh: "{dest}有盐枭勾结恶霸欺压流民，混迹市井查清罪证并教训主谋。",
        en: "A corrupt tycoon oppresses the poor in {dest}; gather proof and teach him a lesson.",
      },
      contribution: 44,
      silver: [36, 56],
      exp: 98,
      pot: 88,
      sect_affinity: 9,
    },
    {
      id: "beggar_urgent_intel",
      tier: 2,
      title: { zh: "历练·急递江湖情报", en: "Trial · Relay Urgent Intel" },
      desc: {
        zh: "将一封关乎五岳与魔教动向的绝密竹签火速送往{dest}暗桩。",
        en: "Rush a coded bamboo tally containing urgent Jianghu intelligence to {dest}.",
      },
      contribution: 54,
      silver: [50, 72],
      exp: 125,
      pot: 110,
      sect_affinity: 11,
    },
    {
      id: "beggar_hunt_traitor",
      tier: 2,
      title: { zh: "历练·追查丐帮叛徒", en: "Trial · Track Sect Traitor" },
      desc: {
        zh: "一名出卖帮中线报的叛徒逃往{dest}，前往查明行踪并清理门户。",
        en: "A traitor who sold sect secrets fled to {dest}; track him down and enforce clan law.",
      },
      contribution: 60,
      silver: [56, 80],
      exp: 140,
      pot: 125,
      sect_affinity: 12,
    },
    {
      id: "beggar_relief_escort",
      tier: 2,
      title: { zh: "历练·济危扶困", en: "Trial · Protect Relief Grain" },
      desc: {
        zh: "护送义商捐助的赈灾粮银抵达{dest}，沿途严防黑道截掠。",
        en: "Guard relief silver bound for {dest} against highwaymen and corrupt guards.",
      },
      contribution: 52,
      silver: [48, 70],
      exp: 120,
      pot: 105,
      sect_affinity: 11,
    },
    {
      id: "beggar_mystery_case",
      tier: 3,
      title: { zh: "历练·查破江湖奇案", en: "Trial · Solve Jianghu Mystery" },
      desc: {
        zh: "{dest}接连发生武林人士离奇失踪案，以丐帮耳目网络查明幕后黑手。",
        en: "Martial artists have mysteriously vanished in {dest}; use Beggar Sect ears to uncover the truth.",
      },
      contribution: 72,
      silver: [70, 96],
      exp: 170,
      pot: 150,
      sect_affinity: 15,
    },
  ],
  unorthodox: [
    {
      id: "unorth_gather_intel",
      tier: 1,
      title: { zh: "历练·搜罗江湖密报", en: "Trial · Gather Covert Intel" },
      desc: {
        zh: "潜入{dest}茶肆酒楼，暗中打探正道各大门派近期的调动与虚实。",
        en: "Infiltrate {dest} teahouses to collect intelligence on rival sects' movements.",
      },
      contribution: 40,
      silver: [34, 52],
      exp: 90,
      pot: 80,
      sect_affinity: 8,
    },
    {
      id: "unorth_rare_ingredients",
      tier: 1,
      title: { zh: "历练·采寻奇药秘材", en: "Trial · Procure Rare Reagents" },
      desc: {
        zh: "前往{dest}暗市搜罗本门炼药或修功所需的珍稀药材与秘料。",
        en: "Procure rare medicinal or alchemical materials from {dest}'s hidden markets.",
      },
      contribution: 42,
      silver: [36, 56],
      exp: 95,
      pot: 85,
      sect_affinity: 9,
    },
    {
      id: "unorth_hunt_defector",
      tier: 2,
      title: { zh: "历练·追拿叛门弟子", en: "Trial · Capture Sect Defector" },
      desc: {
        zh: "一名叛逃弟子携密档逃往{dest}，奉命前往缉拿并追回机密。",
        en: "A defector fled to {dest} with confidential sect records; hunt them down.",
      },
      contribution: 56,
      silver: [54, 78],
      exp: 130,
      pot: 115,
      sect_affinity: 12,
    },
    {
      id: "unorth_intimidate_rival",
      tier: 2,
      title: { zh: "历练·震慑敌对势力", en: "Trial · Intimidate Rival Faction" },
      desc: {
        zh: "{dest}有地方武林势力屡次违逆本门号令，前往立威震慑、令其俯首。",
        en: "A local martial faction in {dest} defied your sect; travel there to make an example of them.",
      },
      contribution: 58,
      silver: [58, 82],
      exp: 138,
      pot: 120,
      sect_affinity: 12,
    },
    {
      id: "unorth_intercept_dispatch",
      tier: 2,
      title: { zh: "历练·截获正道密函", en: "Trial · Intercept Rival Dispatch" },
      desc: {
        zh: "探悉敌对门派信使将途经{dest}，设法截获其随身密函献予师门。",
        en: "A rival sect courier passes through {dest}; intercept their secret letter for your masters.",
      },
      contribution: 60,
      silver: [60, 86],
      exp: 145,
      pot: 128,
      sect_affinity: 13,
    },
    {
      id: "unorth_grand_scheme",
      tier: 3,
      title: { zh: "历练·布局江湖暗棋", en: "Trial · Plant Covert Jianghu Piece" },
      desc: {
        zh: "奉长老密令赴{dest}暗中联络绿林豪客，为本门日后大计埋下关键暗棋。",
        en: "Execute a high-stakes covert liaison in {dest} to advance your sect's grand ambitions.",
      },
      contribution: 75,
      silver: [76, 105],
      exp: 175,
      pot: 155,
      sect_affinity: 15,
    },
  ],
};

const SECT_MISSION_REWARD_POOL = {
  1: ["jinchuang_yao", "shaoxing_wine", "fuzhou_tea", "steel_sword"],
  2: ["heiyu_duanxu", "qingfeng_sword", "liuye_saber", "wubao_wine"],
  3: ["tianxiang_gel", "baicao_dan", "xixing_elixir", "qinggang_sword"],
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

export function ensureSectMissionState(save) {
  if (!save.world) save.world = {};
  if (!save.world.sect_missions || typeof save.world.sect_missions !== "object") {
    save.world.sect_missions = {
      active: null,
      completed_instances: {},
      completed_count: 0,
    };
  }
  if (!save.world.sect_missions.completed_instances || typeof save.world.sect_missions.completed_instances !== "object") {
    save.world.sect_missions.completed_instances = {};
  }
  if (typeof save.world.sect_missions.completed_count !== "number") {
    save.world.sect_missions.completed_count = 0;
  }
  return save.world.sect_missions;
}

/**
 * Hard gate: Player must have trained at least one outer sect martial art (`sect.low_skills`)
 * to level >= 15 (or already be an inner disciple / Shushan Sword Immortal).
 */
export function checkOuterSkillMasteryGate(save, sect, worldData, lang = "zh") {
  const player = save.player;
  const sectState = save.world?.sects?.[sect.id];
  const isInner = sectState?.rank === "inner";
  const immortal = isShushanImmortal(player);

  const outerProgress = (sect.low_skills || []).map((ls) => {
    const curLvl = player.skills?.[ls.skill_id]?.level ?? 0;
    const tpl = worldData.skillsById?.[ls.skill_id];
    return {
      skill_id: ls.skill_id,
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : ls.skill_id,
      level: curLvl,
    };
  });
  const bestLevel = outerProgress.reduce((m, s) => Math.max(m, s.level), 0);
  const qualified = immortal || isInner || bestLevel >= SECT_MISSION_OUTER_SKILL_MIN_LEVEL;

  return {
    qualified,
    min_level: SECT_MISSION_OUTER_SKILL_MIN_LEVEL,
    best_outer_level: bestLevel,
    is_inner: isInner,
    outer_skills: outerProgress,
  };
}

export function getSectMissionCycleInfo(save) {
  const totalKe = save?.world?.time?.total_ke ?? START_TOTAL_KE;
  const elapsedDays = Math.floor(Math.max(0, totalKe) / KE_PER_DAY);
  const cycle = Math.floor(elapsedDays / SECT_MISSION_REFRESH_DAYS);
  const daysUntilRefresh = SECT_MISSION_REFRESH_DAYS - (elapsedDays % SECT_MISSION_REFRESH_DAYS);
  return {
    elapsed_days: elapsedDays,
    cycle,
    refresh_period_days: SECT_MISSION_REFRESH_DAYS,
    days_until_refresh: daysUntilRefresh,
  };
}

export function generateSectMissions(save, sect, lang = "zh") {
  const cycleInfo = getSectMissionCycleInfo(save);
  const saveSeed = String(save?.meta?.rng_seed ?? save?.meta?.created_at ?? "llmd-default");
  const seed = hashString32(`${saveSeed}|sect_mission|${sect.id}|cycle:${cycleInfo.cycle}`);
  const rand = makeSeededRand(seed);

  const archetype = SECT_ARCHETYPE[sect.id] || "righteous";
  const pool = [...(MISSION_POOLS[archetype] || MISSION_POOLS.righteous)];
  const picked = [];
  while (picked.length < SECT_MISSIONS_PER_CYCLE && pool.length > 0) {
    const idx = Math.floor(rand() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }

  const mState = ensureSectMissionState(save);
  const missions = picked.map((tpl) => {
    const city = TARGET_CITIES[Math.floor(rand() * TARGET_CITIES.length)];
    const [minS, maxS] = tpl.silver;
    const silverReward = minS + Math.floor(rand() * (maxS - minS + 1));
    const missionId = `${sect.id}_m_c${cycleInfo.cycle}_${tpl.id}`;
    const isActive = mState.active?.mission_id === missionId;
    const isCompleted = Boolean(mState.completed_instances[missionId]);
    const destName = lang === "en" ? city.en : city.zh;

    return {
      mission_id: missionId,
      template_id: tpl.id,
      sect_id: sect.id,
      tier: tpl.tier,
      title: tpl.title[lang] ?? tpl.title.zh,
      desc: (tpl.desc[lang] ?? tpl.desc.zh).replace(/\{dest\}/g, destName),
      target_city: city.id,
      target_city_name: destName,
      contribution_reward: tpl.contribution,
      silver_reward: silverReward,
      exp_reward: tpl.exp,
      pot_reward: tpl.pot,
      sect_affinity_reward: tpl.sect_affinity,
      bonus_item_pool: SECT_MISSION_REWARD_POOL[tpl.tier] || SECT_MISSION_REWARD_POOL[1],
      status: isCompleted ? "completed" : isActive ? "accepted" : "available",
    };
  });

  return {
    sect_id: sect.id,
    sect_name: sect.name[lang] ?? sect.name.zh,
    ...cycleInfo,
    missions,
  };
}

export function acceptSectMission(save, sect, missionId, worldData, lang = "zh") {
  const gate = checkOuterSkillMasteryGate(save, sect, worldData, lang);
  if (!gate.qualified) {
    throw new SoftError(
      ERROR_CODES.SKILL_REQUIREMENT_UNMET,
      `Outer sect martial arts mastery insufficient: train any outer skill of ${sect.name[lang] ?? sect.name.zh} to level >= ${gate.min_level} before taking outside-sect Jianghu trials (current highest: ${gate.best_outer_level}).`,
      `Learn and practice one of [${gate.outer_skills.map((s) => `${s.skill_id}(lv.${s.level})`).join(", ")}] to lv.${gate.min_level}+ first.`
    );
  }

  const mState = ensureSectMissionState(save);
  if (mState.active) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `You already have an active sect Jianghu trial: '${mState.active.mission_id}' (${mState.active.title}).`,
      "Complete or abandon it first with `sect mission complete|abandon`."
    );
  }

  const board = generateSectMissions(save, sect, lang);
  const cleanId = String(missionId || "").trim();
  const target = board.missions.find((m) => m.mission_id === cleanId || m.template_id === cleanId);
  if (!target) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Sect trial '${cleanId}' is not available in the current 7-day cycle.`,
      "Run `sect mission list` to see available trials."
    );
  }
  if (target.status === "completed") {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `Trial '${target.mission_id}' has already been completed this cycle.`,
      `Wait ${board.days_until_refresh} day(s) for the next refresh or pick another trial.`
    );
  }

  const record = {
    mission_id: target.mission_id,
    template_id: target.template_id,
    sect_id: sect.id,
    sect_room_id: sect.room_id,
    tier: target.tier,
    title: target.title,
    desc: target.desc,
    target_city: target.target_city,
    target_city_name: target.target_city_name,
    contribution_reward: target.contribution_reward,
    silver_reward: target.silver_reward,
    exp_reward: target.exp_reward,
    pot_reward: target.pot_reward,
    sect_affinity_reward: target.sect_affinity_reward,
    bonus_item_pool: target.bonus_item_pool,
    arrived_target: false,
    accepted_day: board.elapsed_days,
  };
  mState.active = record;
  return {
    mission: record,
    gate,
    stop_and_await_player: true,
    gm_pacing:
      lang === "en"
        ? `STOP HERE and hand control back to the player! Describe receiving the sect trial to ${record.target_city_name}; do NOT auto-travel.`
        : `【立刻停步交还玩家】已领受前往${record.target_city_name}的门派历练。请描写师门叮嘱并交还选择权，严禁替玩家自动下山赶路！`,
  };
}

/**
 * Called when player travels into a city room; marks arrived_target = true for matching active sect mission.
 */
export function markSectMissionCityArrival(save, destRoom, lang = "zh") {
  const mState = save?.world?.sect_missions;
  const active = mState?.active;
  if (!active || !destRoom?.region) return null;
  if (active.target_city === destRoom.region && !active.arrived_target) {
    active.arrived_target = true;
    return {
      type: "SECT_MISSION_TARGET_REACHED",
      mission_id: active.mission_id,
      title: active.title,
      target_city: active.target_city,
      detail:
        lang === "en"
          ? `You arrived at ${active.target_city_name} for your sect trial "${active.title}". Once handled, run 'sect mission complete' here or back at your sect.`
          : `你已抵达门派历练「${active.title}」的目标地${active.target_city_name}！办妥后可在此地或回山门执行 \`sect mission complete\` 复命领赏（途中 GM 可随机决定是否遇人并掷 21 面骰）。`,
    };
  }
  return null;
}

export function completeSectMission(save, room, rng, worldData, lang = "zh") {
  const mState = ensureSectMissionState(save);
  const active = mState.active;
  if (!active) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      "You have no active sect Jianghu trial.",
      "Visit your sect headquarters and run `sect mission list`."
    );
  }

  if (room?.region === active.target_city) {
    active.arrived_target = true;
  }

  if (!active.arrived_target) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      `You have not yet traveled to ${active.target_city_name} to carry out "${active.title}".`,
      `Travel to ${active.target_city} (go travel ${active.target_city}) first.`
    );
  }

  mState.active = null;
  mState.completed_instances[active.mission_id] = true;
  mState.completed_count += 1;

  // Grant contribution, silver, exp, potential, sect affinity, bonus item
  if (!save.world.sects) save.world.sects = {};
  if (!save.world.sects[active.sect_id]) {
    save.world.sects[active.sect_id] = { contribution: 0, rank: "outer", daily_chores: 0, daily_coach: 0 };
  }
  save.world.sects[active.sect_id].contribution =
    (save.world.sects[active.sect_id].contribution ?? 0) + active.contribution_reward;

  if (!save.world.sect_affinities) save.world.sect_affinities = {};
  save.world.sect_affinities[active.sect_id] = Math.min(
    100,
    (save.world.sect_affinities[active.sect_id] ?? 0) + active.sect_affinity_reward
  );

  save.player.silver = (save.player.silver ?? 0) + active.silver_reward;
  save.player.exp = (save.player.exp ?? 0) + active.exp_reward;
  save.player.potential = (save.player.potential ?? 0) + active.pot_reward;

  const validPool = (active.bonus_item_pool || []).filter((id) => Boolean(worldData.itemsById?.[id]));
  let bonusItem = null;
  if (validPool.length > 0) {
    const pickIdx =
      rng && typeof rng.int === "function"
        ? rng.int(0, validPool.length - 1)
        : Math.floor(Math.random() * validPool.length);
    const itemId = validPool[pickIdx];
    addInvItem(save.player, itemId, 1);
    const tpl = worldData.itemsById[itemId];
    bonusItem = { id: itemId, name: tpl?.name?.[lang] ?? tpl?.name?.zh ?? itemId, qty: 1 };
  }

  return {
    completed_mission: {
      mission_id: active.mission_id,
      title: active.title,
      sect_id: active.sect_id,
      target_city: active.target_city,
    },
    rewards: {
      contribution: active.contribution_reward,
      silver: active.silver_reward,
      exp: active.exp_reward,
      potential: active.pot_reward,
      sect_affinity_delta: active.sect_affinity_reward,
      bonus_item: bonusItem,
    },
    total_contribution: save.world.sects[active.sect_id].contribution,
    completed_count: mState.completed_count,
  };
}

export function abandonSectMission(save) {
  const mState = ensureSectMissionState(save);
  if (!mState.active) {
    throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, "No active sect Jianghu trial to abandon.");
  }
  const removed = mState.active;
  mState.active = null;
  return { abandoned_mission_id: removed.mission_id, title: removed.title };
}
