import { isShushanImmortal } from "./shushan.js";
import { DAYS_PER_MONTH, DAYS_PER_YEAR, formatVirtualTime, KE_PER_DAY, START_TOTAL_KE } from "./time.js";

export const AUTONOMOUS_TRAJECTORIES = Object.freeze([
  "sunmoon_unified",
  "wuyue_unified",
  "jianghu_fractured_30y",
  "kuihua_apocalypse",
]);

export const WORLD_ENDINGS = Object.freeze({
  sunmoon_unified: {
    id: "sunmoon_unified",
    name: { zh: "日月神教一统江湖", en: "Sun Moon Cult Unifies the Jianghu" },
    summary: {
      zh: "主角长年缺席江湖纷争。五岳与正道在内耗中接连折损，日月神教趁势席卷中原，少林武当封山避世，武林彻底归入黑木崖号令，“文成武德”之声响彻南北。",
      en: "In the protagonist's absence, the orthodox sects bleed out in internal strife. The Sun Moon Cult sweeps across the Central Plains from Black Wood Cliff, forcing Shaolin and Wudang to seal their gates as the Jianghu bows to one banner.",
    },
  },
  wuyue_unified: {
    id: "wuyue_unified",
    name: { zh: "五岳剑派一统江湖", en: "Five Mountains Sword Sects Unify the Jianghu" },
    summary: {
      zh: "主角未曾插手世局。嵩山封禅台五岳并派成局，左冷禅合五岳精锐北上奇袭黑木崖、重创魔教主力，五岳剑派终成武林正邪共尊的唯一霸主。",
      en: "Without the protagonist's interference, Zuo Lengchan merges the Five Mountains Sword Sects atop Mount Song and storms Black Wood Cliff, establishing Five Mountains hegemony over the entire Jianghu.",
    },
  },
  jianghu_fractured_30y: {
    id: "jianghu_fractured_30y",
    name: { zh: "三十载仍一盘散沙", en: "Thirty Years of Fractured Strife" },
    summary: {
      zh: "三十载光阴流转，正魔与五岳多方相互掣肘、两败俱伤，旧代绝世宗师相继凋零或归隐。庆历三十一年之际，天下武林依旧门户林立、群雄割据，无人能成一统。",
      en: "Thirty years pass in endless attrition. Grandmasters fade into history while sects, cults, and rogue clans remain locked in fragmented rivalry—even after three decades, the Jianghu stays divided.",
    },
  },
  kuihua_apocalypse: {
    id: "kuihua_apocalypse",
    name: { zh: "正派围杀东方不败·葵花老祖灭世", en: "Orthodox Coalition Slays Dongfang -> Kuihua Apocalypse" },
    summary: {
      zh: "少林、武当与五岳联手血战黑木崖，拼死围杀东方不败。然而东方既陨，触发深宫百年禁制——活了数百岁的葵花老祖黄裳破关出世，以绝世半仙修为横扫六大门派、清算百年江湖，武林迎来浩劫灭世。",
      en: "An orthodox coalition storms Black Wood Cliff and slays Dongfang Bubai—only to trigger the ancient palace seal. Centuries-old Sunflower Founder Huang Shang emerges from the Forbidden City and sweeps the Jianghu into ruin.",
    },
  },
  player_finale_victory: {
    id: "player_finale_victory",
    name: { zh: "终结葵花百年棋局", en: "Conqueror of the Sunflower Conspiracy" },
    summary: {
      zh: "主角亲手闯入皇城深宫大内，力克数百年半仙大太监黄裳，彻底终结《葵花宝典》操纵江湖百年的棋局，留下一段传颂千古的武林传奇。",
      en: "Having entered the Forbidden Sanctum and defeated centuries-old Grand Eunuch Huang Shang, the protagonist shatters the Sunflower Manual's century-long shadow over the Jianghu.",
    },
  },
  mortal_lifespan_end: {
    id: "mortal_lifespan_end",
    name: { zh: "寿元尽终·归隐尘土", en: "Natural Lifespan Reached" },
    summary: {
      zh: "岁月如梭，凡胎终有尽时。主角一生阅尽江湖浮沉，终因大限已至安然辞世，只留一段往事随风流转。",
      en: "Time spares no mortal flesh. Having lived through the tides of the Jianghu, the protagonist peacefully reaches the end of their natural lifespan.",
    },
  },
});

export const CANON_START_DAY = 60;
export const GOLDEN_BASIN_START_DAY = 90;
export const SIGUO_PENANCE_START_DAY = 105;
export const AUTONOMOUS_MILESTONE_DAYS = Object.freeze([60, 90, 105, 180, 360, 720, 1080, 1440, 2160, 3600, 7200, 10800]);

export const STORY_NODE_TEMPLATES = Object.freeze([
  {
    id: "fuwei_crisis",
    name: { zh: "福威镖局风波", en: "Fuwei Escort Crisis" },
    region: "fuzhou",
    initial_status: "dormant",
    possible_outcomes: [
      "canon_massacre",
      "fuwei_saved",
      "player_takes_fuwei",
      "bixie_destroyed",
    ],
    edges: ["huashan_schism", "songshan_merger", "palace_finale"],
    initial_rumor: null,
  },
  {
    id: "golden_basin",
    name: { zh: "衡阳金盆洗手", en: "Hengyang Golden Basin Retirement" },
    region: "hengyang",
    initial_status: "dormant",
    possible_outcomes: [
      "canon_tragedy",
      "liu_qu_saved",
      "songshan_humiliated",
      "xiaoao_melody_spread",
    ],
    edges: ["luoyang_melody", "songshan_merger", "palace_finale"],
    initial_rumor: null,
  },
  {
    id: "huashan_schism",
    name: { zh: "华山剑气与伪君子之局", en: "Mount Hua Schism & Yue Buqun" },
    region: "huashan",
    initial_status: "dormant",
    possible_outcomes: [
      "yue_plots_bixie",
      "yue_exposed",
      "player_leads_huashan",
      "feng_qingyang_intervenes",
    ],
    edges: ["songshan_merger", "palace_finale"],
    initial_rumor: null,
  },
  {
    id: "luoyang_melody",
    name: { zh: "洛阳绿竹巷与正魔交锋", en: "Luoyang Green Bamboo & Cult Intrigue" },
    region: "luoyang",
    initial_status: "dormant",
    possible_outcomes: [
      "yingying_allies",
      "zhengmo_war",
      "player_joins_sunmoon",
    ],
    edges: ["meizhuang_prison", "shaolin_secret", "heimuya_coup"],
    initial_rumor: null,
  },
  {
    id: "meizhuang_prison",
    name: { zh: "西湖梅庄水牢变局", en: "West Lake Plum Manor Dungeon" },
    region: "meizhuang",
    initial_status: "dormant",
    possible_outcomes: [
      "ren_woxing_freed",
      "ren_woxing_contained",
      "meizhuang_allied",
    ],
    edges: ["heimuya_coup", "shaolin_secret"],
    initial_rumor: null,
  },
  {
    id: "songshan_merger",
    name: { zh: "嵩山封禅台五岳并派", en: "Mount Song Five Mountains Merger" },
    region: "songshan",
    initial_status: "dormant",
    possible_outcomes: [
      "zuo_merges_wuyue",
      "songshan_cleared",
      "songshan_usurped",
      "wuyue_merged_player",
    ],
    edges: ["huashan_schism", "heimuya_coup", "palace_finale"],
    initial_rumor: null,
  },
  {
    id: "shaolin_secret",
    name: { zh: "少林藏经与葵花溯源", en: "Shaolin Secret & Sunflower Origin" },
    region: "shaolin",
    initial_status: "dormant",
    possible_outcomes: [
      "fangzheng_reveals_palace",
      "player_joins_shaolin",
      "shaolin_besieged",
    ],
    edges: ["heimuya_coup", "palace_finale"],
    initial_rumor: null,
  },
  {
    id: "heimuya_coup",
    name: { zh: "黑木崖风云与东方不败", en: "Black Wood Cliff & Dongfang Bubai" },
    region: "heimuya",
    initial_status: "dormant",
    possible_outcomes: [
      "dongfang_secluded",
      "dongfang_marches_for_yang",
      "dongfang_defeated",
      "dongfang_marches_defeated",
      "player_rules_sunmoon",
    ],
    edges: ["palace_finale"],
    initial_rumor: null,
  },
  {
    id: "palace_finale",
    name: { zh: "葵花老祖黄裳出世与深宫终局", en: "Sunflower Founder Huang Shang Finale" },
    region: "palace",
    initial_status: "dormant",
    possible_outcomes: [
      "huang_shang_emerged",
      "huang_shang_defeated",
      "palace_truce_if",
    ],
    edges: [],
    initial_rumor: null,
  },
]);

export const NODE_TEMPLATES_BY_ID = Object.freeze(
  Object.fromEntries(STORY_NODE_TEMPLATES.map((n) => [n.id, n]))
);

const OUTCOME_TO_WORLD_FLAGS = Object.freeze({
  fuwei_saved: ["fuwei_saved"],
  player_takes_fuwei: ["fuwei_saved"],
  liu_qu_saved: ["liu_qu_saved"],
  yue_exposed: ["yue_exposed"],
  player_leads_huashan: ["yue_exposed", "joined_huashan"],
  ren_woxing_freed: ["meizhuang_cleared", "ren_woxing_freed"],
  shaolin_three_duels: ["shaolin_three_duels"],
  songshan_cleared: ["songshan_cleared"],
  songshan_usurped: ["songshan_cleared", "songshan_usurped"],
  wuyue_merged_player: ["songshan_cleared", "wuyue_merged_player"],
  player_joins_shaolin: ["joined_shaolin"],
  player_joins_sunmoon: ["joined_sunmoon"],
  player_rules_sunmoon: ["joined_sunmoon"],
  huang_shang_emerged: ["palace_unlocked", "huang_shang_emerged"],
  huang_shang_defeated: ["huang_shang_defeated", "game_cleared"],
});

const INITIAL_AMBIENT_RUMORS = Object.freeze([
  {
    id: "rumor_init_peace_fuzhou",
    zh: "今春东南海路商贸兴旺，福州福威镖局声威正盛；唯有消息灵通者偶提四川青城派近年颇显沉寂。",
    en: "Spring trade flourishes across the southeast; Fuwei Escort Agency prospers in Fuzhou while Sichuan's Qingcheng Sect stays unusually quiet.",
  },
  {
    id: "rumor_init_peace_jianghu",
    zh: "五岳剑派与少林、武当表面相安无事，衡山刘正风平日唯好音律诗酒，四方豪客各自游历江湖。",
    en: "An uneasy peace holds across the Five Mountains, Shaolin, and Wudang; in Hengyang, Liu Zhengfeng passes quiet days with music and tea.",
  },
]);

export function createInitialStoryDb(lang = "zh") {
  const nodes = {};
  const rumors = [];
  for (const tpl of STORY_NODE_TEMPLATES) {
    nodes[tpl.id] = {
      id: tpl.id,
      name: tpl.name,
      region: tpl.region,
      status: tpl.initial_status,
      current_outcome: null,
      possible_outcomes: [...tpl.possible_outcomes],
      edges: [...tpl.edges],
      rumor: tpl.initial_rumor ? (tpl.initial_rumor[lang] ?? tpl.initial_rumor.zh) : null,
      updated_at: "庆历元年 三月初一",
    };
    if (tpl.initial_rumor) {
      rumors.push({
        id: `rumor_init_${tpl.id}`,
        node_id: tpl.id,
        time: "庆历元年 三月初一",
        text: tpl.initial_rumor[lang] ?? tpl.initial_rumor.zh,
        pinned: false,
      });
    }
  }
  for (const r of INITIAL_AMBIENT_RUMORS) {
    rumors.push({
      id: r.id,
      node_id: null,
      time: "庆历元年 三月初一",
      text: r[lang] ?? r.zh,
      pinned: false,
    });
  }
  return {
    version: 1,
    nodes,
    choices: [],
    rumors,
    clues: [],
    custom_items: {},
    dynamic_quests: [],
    world_trajectory: null,
    world_ending: null,
    autonomous_chronicle: [],
    processed_milestones: [],
  };
}

export function ensureStoryDb(save) {
  const lang = save?.meta?.lang === "en" ? "en" : "zh";
  if (!save.story_db || !save.story_db.nodes) {
    save.story_db = createInitialStoryDb(lang);
  }
  if (!Array.isArray(save.story_db.clues)) save.story_db.clues = [];
  if (!save.story_db.custom_items || typeof save.story_db.custom_items !== "object") {
    save.story_db.custom_items = {};
  }
  if (!Array.isArray(save.story_db.dynamic_quests)) save.story_db.dynamic_quests = [];
  if (save.story_db.world_trajectory === undefined) save.story_db.world_trajectory = null;
  if (save.story_db.world_ending === undefined) save.story_db.world_ending = null;
  if (!Array.isArray(save.story_db.autonomous_chronicle)) save.story_db.autonomous_chronicle = [];
  if (!Array.isArray(save.story_db.processed_milestones)) save.story_db.processed_milestones = [];
  return save.story_db;
}

export function pushRumor(db, { nodeId = null, time, text, pinned = false }) {
  if (!text) return null;
  const entry = {
    id: `rumor_${db.rumors.length + 1}`,
    node_id: nodeId,
    time,
    text: String(text).trim().slice(0, 140),
    pinned: Boolean(pinned),
  };
  db.rumors.push(entry);
  // Keep pinned rumors + last 14 regular rumors
  const pinnedList = db.rumors.filter((r) => r.pinned);
  const regularList = db.rumors.filter((r) => !r.pinned).slice(-14);
  db.rumors = [...pinnedList, ...regularList];
  return entry;
}

/**
 * Hard Finale Anchor: whenever Dongfang Bubai is defeated (in combat OR via any IF story branch),
 * immediately trigger the Sunflower Founder Huang Shang's emergence and unlock the Imperial Palace.
 */
export function triggerKuihuaFounderEmergence(save, { outcome = "dongfang_defeated", reason = null, lang = "zh" } = {}) {
  const db = ensureStoryDb(save);
  const timeStr = formatVirtualTime(save.world?.time, lang);
  save.world.flags.dongfang_defeated = true;
  save.world.flags.palace_unlocked = true;
  save.world.flags.huang_shang_emerged = true;

  if (db.nodes.heimuya_coup) {
    db.nodes.heimuya_coup.status = "resolved";
    db.nodes.heimuya_coup.current_outcome = outcome;
    db.nodes.heimuya_coup.updated_at = timeStr;
  }
  if (db.nodes.palace_finale && db.nodes.palace_finale.status !== "resolved") {
    db.nodes.palace_finale.status = "brewing";
    db.nodes.palace_finale.current_outcome = "huang_shang_emerged";
    db.nodes.palace_finale.updated_at = timeStr;
    const emergenceRumor =
      lang === "en"
        ? "Dongfang Bubai has fallen! From deep within the Forbidden Palace, the centuries-old Sunflower Manual founder Huang Shang finally emerges!"
        : "东方不败既败，皇城深宫震动——《葵花宝典》创始人、数百岁半仙大太监【黄裳】破关出世！";
    db.nodes.palace_finale.rumor = emergenceRumor;
    pushRumor(db, {
      nodeId: "palace_finale",
      time: timeStr,
      text: emergenceRumor,
      pinned: true,
    });
  }

  db.choices.push({
    id: `choice_${db.choices.length + 1}`,
    time: timeStr,
    node_id: "heimuya_coup",
    summary:
      reason ||
      (lang === "en"
        ? `Defeated Dongfang Bubai (${outcome}), triggering Sunflower Founder Huang Shang's emergence.`
        : `击败东方不败（${outcome}），触发皇城深宫葵花老祖黄裳出世终局事件。`),
    tags: ["dongfang_defeated", "huang_shang_emerged", "finale"],
    impact_nodes: ["palace_finale"],
  });

  return {
    triggered: true,
    node_id: "palace_finale",
    huang_shang_emerged: true,
    palace_unlocked: true,
  };
}

export function advanceStoryNode(save, { nodeId, status, outcome, rumor, summary, tags = [] }, lang = "zh") {
  const db = ensureStoryDb(save);
  const node = db.nodes[nodeId];
  if (!node) return null;

  const timeStr = formatVirtualTime(save.world?.time, lang);
  if (status) node.status = status;
  if (outcome) node.current_outcome = outcome;
  if (rumor) {
    node.rumor = rumor;
    pushRumor(db, { nodeId, time: timeStr, text: rumor, pinned: false });
  }
  node.updated_at = timeStr;

  // Sync legacy world flags when outcome maps cleanly to known IF ripples
  const mappedFlags = outcome ? OUTCOME_TO_WORLD_FLAGS[outcome] || [] : [];
  for (const fl of mappedFlags) {
    save.world.flags[fl] = true;
  }

  // Sync NPC placements when canon crisis arcs begin brewing
  const relocatedNpcs = [];
  if (nodeId === "fuwei_crisis" && status === "brewing") {
    const yu = save.world?.npcs?.yu_canghai;
    if (yu && yu.alive && !yu.is_companion && !save.world?.flags?.fuwei_saved && yu.room_id === "qingcheng") {
      yu.room_id = "fuzhou";
      relocatedNpcs.push({ npc_id: "yu_canghai", from: "qingcheng", to: "fuzhou" });
    }
  } else if (nodeId === "golden_basin" && status === "brewing") {
    const fei = save.world?.npcs?.fei_bin;
    if (
      fei &&
      fei.alive &&
      !fei.is_companion &&
      !save.world?.flags?.liu_qu_saved &&
      (fei.room_id === "songshan" || fei.room_id === "songshan_hall")
    ) {
      const fromRoom = fei.room_id;
      fei.room_id = "liu_manor";
      relocatedNpcs.push({ npc_id: "fei_bin", from: fromRoom, to: "liu_manor" });
    }
  }

  // Record relational choice entry if summary or outcome provided
  let choiceEntry = null;
  if (summary || outcome) {
    choiceEntry = {
      id: `choice_${db.choices.length + 1}`,
      time: timeStr,
      node_id: nodeId,
      summary: summary || `${node.name[lang] ?? node.name.zh}: ${outcome}`,
      tags: Array.from(new Set([nodeId, ...(outcome ? [outcome] : []), ...tags])),
      impact_nodes: [...(node.edges || [])],
    };
    db.choices.push(choiceEntry);
  }

  // Hard Finale Anchor: any Dongfang defeat outcome triggers Kuihua Founder emergence
  let finaleTrigger = null;
  if (
    nodeId === "heimuya_coup" &&
    outcome &&
    (outcome === "dongfang_defeated" || outcome.includes("defeated"))
  ) {
    finaleTrigger = triggerKuihuaFounderEmergence(save, {
      outcome,
      reason: summary || null,
      lang,
    });
  }

  return {
    node,
    choice: choiceEntry,
    synced_flags: mappedFlags,
    ...(relocatedNpcs.length > 0 ? { relocated_npcs: relocatedNpcs } : {}),
    connected_nodes: (node.edges || []).map((eid) => ({
      id: eid,
      status: db.nodes[eid]?.status ?? "dormant",
      current_outcome: db.nodes[eid]?.current_outcome ?? null,
    })),
    finale_trigger: finaleTrigger,
  };
}

export function recordStoryChoice(save, { nodeId = null, summary, tags = [], rumor = null }, lang = "zh") {
  const db = ensureStoryDb(save);
  const timeStr = formatVirtualTime(save.world?.time, lang);
  const impactNodes = nodeId && db.nodes[nodeId] ? [...db.nodes[nodeId].edges] : [];
  const entry = {
    id: `choice_${db.choices.length + 1}`,
    time: timeStr,
    node_id: nodeId,
    summary: String(summary).trim().slice(0, 160),
    tags: Array.from(new Set([...(nodeId ? [nodeId] : []), ...tags])),
    impact_nodes: impactNodes,
  };
  db.choices.push(entry);
  let rumorEntry = null;
  if (rumor) {
    rumorEntry = pushRumor(db, { nodeId, time: timeStr, text: rumor, pinned: false });
  }
  return { choice: entry, rumor: rumorEntry };
}

export function getWorldPhaseInfo(save, lang = "zh") {
  const db = ensureStoryDb(save);
  const { elapsedDays } = getElapsedDaysAndYears(save);
  const daysUntilCanon = Math.max(0, CANON_START_DAY - elapsedDays);
  const allDormant = Object.values(db.nodes || {}).every((n) => n.status === "dormant");
  const gameEnded = Boolean(save.world?.flags?.game_ended || db.world_ending);
  const worldPhase = gameEnded
    ? "world_ended"
    : elapsedDays < CANON_START_DAY && allDormant
      ? "pre_canon_calm"
      : "canon_unfolding";

  let phaseNote = null;
  if (worldPhase === "pre_canon_calm") {
    phaseNote =
      lang === "en"
        ? `Pre-canon calm period (${daysUntilCanon} days until Year 1 M5 D1): Fuzhou's Fuwei Escort is thriving (Yu Canghai is still at Qingcheng) and Hengyang's Liu Manor is peaceful (Fei Bin is still at Songshan). Focus on exploration, training, sects, and world immersion—do NOT stage the massacre eve prematurely.`
        : `原著剧情前缓冲期（距庆历元年五月初一尚余 ${daysUntilCanon} 日）：福州福威镖局目前安稳兴旺（余沧海尚在青城），衡阳刘府清静如常（费彬尚在嵩山）。此时适合逛城、练级、拜师与了解江湖，切勿提前演绎灭门前夜或金盆洗手惨变。`;
  }

  return {
    elapsed_days: elapsedDays,
    canon_start_day: CANON_START_DAY,
    days_until_canon: daysUntilCanon,
    world_phase: worldPhase,
    ...(phaseNote ? { phase_note: phaseNote } : {}),
  };
}

export function buildStoryGraphSummary(save, lang = "zh") {
  const db = ensureStoryDb(save);
  const allNodes = Object.values(db.nodes);
  const brewing = allNodes
    .filter((n) => n.status === "brewing")
    .map((n) => ({ id: n.id, name: n.name[lang] ?? n.name.zh, outcome: n.current_outcome }));
  const resolved = allNodes
    .filter((n) => n.status === "resolved")
    .map((n) => ({ id: n.id, name: n.name[lang] ?? n.name.zh, outcome: n.current_outcome }));
  const recentRumors = db.rumors.slice(-4).map((r) => `[${r.time}] ${r.text}`);
  const phaseInfo = getWorldPhaseInfo(save, lang);
  return {
    game_ended: Boolean(save.world?.flags?.game_ended),
    ...phaseInfo,
    world_trajectory: db.world_trajectory ?? null,
    world_ending: db.world_ending ?? null,
    autonomous_chronicle_count: (db.autonomous_chronicle || []).length,
    huang_shang_emerged: Boolean(save.world?.flags?.huang_shang_emerged),
    brewing_nodes: brewing,
    resolved_nodes: resolved,
    recent_rumors: recentRumors,
    recent_clues: db.clues.slice(-4).map((c) => `${c.title}: ${c.detail}`),
    total_choices_recorded: db.choices.length,
    total_clues: db.clues.length,
    custom_items_count: Object.keys(db.custom_items).length,
    active_dynamic_quests: db.dynamic_quests
      .filter((q) => q.status === "active")
      .map((q) => ({ id: q.id, giver: q.giver, title: q.title, node_id: q.node_id })),
  };
}

export function getElapsedDaysAndYears(save) {
  const totalKe = save?.world?.time?.total_ke ?? START_TOTAL_KE;
  const elapsedDays = Math.max(0, Math.floor((totalKe - START_TOTAL_KE) / KE_PER_DAY));
  const elapsedYears = Number((elapsedDays / DAYS_PER_YEAR).toFixed(2));
  return { elapsedDays, elapsedYears };
}

export function finalizeWorldEnding(save, { endingId, customSummary = null, lang = "zh" } = {}) {
  const tpl = WORLD_ENDINGS[endingId];
  if (!tpl) return null;
  const db = ensureStoryDb(save);
  const timeStr = formatVirtualTime(save.world?.time, lang);
  const { elapsedYears } = getElapsedDaysAndYears(save);
  const summary = customSummary ? String(customSummary).trim() : (tpl.summary[lang] ?? tpl.summary.zh);
  const epilogueInstruction =
    lang === "en"
      ? "A World Ending has triggered and this run has concluded. Summarize the Jianghu events using summary and chronicle, freely narrate an epilogue (后日谈), and end the session without further world simulation."
      : "世界线结局已触发，本局游戏正式完结。请结合 summary 与 chronicle 完整总结江湖在主角缺席或历经风云后的最终变迁，并自由发挥一段后日谈收束全篇；无需再继续推演后续事件。";

  const endingObj = {
    id: endingId,
    name: tpl.name[lang] ?? tpl.name.zh,
    triggered_at: timeStr,
    elapsed_years: elapsedYears,
    summary,
    chronicle: [...db.autonomous_chronicle],
    epilogue_instruction: epilogueInstruction,
  };

  db.world_ending = endingObj;
  save.world.flags.game_ended = true;
  save.world.flags.game_cleared = true;
  save.world.flags.world_ending_id = endingId;
  pushRumor(db, {
    nodeId: "palace_finale",
    time: timeStr,
    text: `${endingObj.name}：${summary.slice(0, 110)}`,
    pinned: true,
  });

  return endingObj;
}

export function resolveWorldTrajectory(save, rng = null) {
  const db = ensureStoryDb(save);
  if (db.world_trajectory && AUTONOMOUS_TRAJECTORIES.includes(db.world_trajectory)) {
    return db.world_trajectory;
  }
  const fl = save.world?.flags || {};
  let chosen;
  if (fl.huang_shang_emerged && !fl.huang_shang_defeated) {
    chosen = "kuihua_apocalypse";
  } else if (fl.wuyue_merged_player || fl.songshan_usurped || fl.joined_songshan) {
    chosen = "wuyue_unified";
  } else if (fl.joined_sunmoon) {
    chosen = "sunmoon_unified";
  } else if (fl.fuwei_saved && fl.liu_qu_saved && fl.yue_exposed) {
    chosen = "jianghu_fractured_30y";
  } else {
    const idx = rng ? rng.int(0, AUTONOMOUS_TRAJECTORIES.length - 1, "world_trajectory") : 0;
    chosen = AUTONOMOUS_TRAJECTORIES[idx];
  }
  db.world_trajectory = chosen;
  return chosen;
}

function recordAutonomousMilestone(save, db, { milestoneId, nodeId = null, dayThreshold, text, lang }) {
  const timeStr = formatVirtualTime(save.world?.time, lang);
  const entry = {
    time: timeStr,
    year: Number((dayThreshold / DAYS_PER_YEAR).toFixed(2)),
    milestone: milestoneId,
    node_id: nodeId,
    text,
  };
  db.autonomous_chronicle.push(entry);
  return entry;
}

/**
 * Advance off-screen Jianghu story nodes & world endings autonomously as virtual time passes.
 * Halts immediately once a World Ending triggers so no post-ending simulation occurs.
 */
export function advanceAutonomousWorld(save, { rng = null, lang = "zh" } = {}) {
  const db = ensureStoryDb(save);
  if (save.world?.flags?.game_ended || db.world_ending) {
    return { progressed: [], world_ending: db.world_ending, halted: true };
  }

  const { elapsedDays } = getElapsedDaysAndYears(save);
  const progressed = [];
  const fl = save.world?.flags || {};

  const isDone = (id) => db.processed_milestones.includes(id);
  const markDone = (id) => {
    if (!db.processed_milestones.includes(id)) db.processed_milestones.push(id);
  };

  // Day 60 (2 months, Year 1 M5 D1): Canon starts — Yu Canghai marches south to Fuzhou
  if (elapsedDays >= CANON_START_DAY && !isDone("m_canon_fuwei")) {
    markDone("m_canon_fuwei");
    if (db.nodes.fuwei_crisis?.status === "dormant" && !fl.fuwei_saved && save.world?.npcs?.yu_canghai?.alive !== false) {
      const text =
        lang === "en"
          ? "Two months pass (M5 D1): Rumors of Fuwei Escort's Bixie Sword Manual erupt across the Jianghu; Qingcheng's Yu Canghai marches south into Fuzhou!"
          : "开局满两月（庆历元年五月初一），《辟邪剑谱》流言骤然传遍江湖，青城派余沧海率众南下逼近福州福威镖局！";
      advanceStoryNode(
        save,
        { nodeId: "fuwei_crisis", status: "brewing", rumor: text, summary: text, tags: ["autonomous", "canon_start"] },
        lang
      );
      progressed.push(
        recordAutonomousMilestone(save, db, { milestoneId: "m_canon_fuwei", nodeId: "fuwei_crisis", dayThreshold: CANON_START_DAY, text, lang })
      );
    }
  }

  // Day 90 (3 months, Year 1 M6 D1): Golden Basin preparations begin — Fei Bin marches south to Hengyang
  if (elapsedDays >= GOLDEN_BASIN_START_DAY && !isDone("m_canon_golden_basin")) {
    markDone("m_canon_golden_basin");
    if (db.nodes.golden_basin?.status === "dormant" && !fl.liu_qu_saved && save.world?.npcs?.fei_bin?.alive !== false) {
      const text =
        lang === "en"
          ? "Three months pass (M6 D1): Liu Zhengfeng sends out invitations for his Golden Basin retirement in Hengyang while Mount Song dispatches Fei Bin south!"
          : "三月既过（庆历元年六月初一），衡山派刘正风广发英雄帖筹备金盆洗手，嵩山派却暗派大嵩阳手费彬南下衡阳发难！";
      advanceStoryNode(
        save,
        { nodeId: "golden_basin", status: "brewing", rumor: text, summary: text, tags: ["autonomous", "canon_start"] },
        lang
      );
      progressed.push(
        recordAutonomousMilestone(save, db, {
          milestoneId: "m_canon_golden_basin",
          nodeId: "golden_basin",
          dayThreshold: GOLDEN_BASIN_START_DAY,
          text,
          lang,
        })
      );
    }
  }

  // Day 105 (Year 1 M6 D16): Linghu Chong sent to Mount Hua Repentance Cliff for penance
  if (elapsedDays >= SIGUO_PENANCE_START_DAY && !isDone("m_canon_siguo_penance")) {
    markDone("m_canon_siguo_penance");
    const lhc = save.world?.npcs?.linghu_chong;
    if (lhc && lhc.alive && !lhc.is_companion && lhc.room_id === "hengyang") {
      lhc.room_id = "siguo_cliff";
      save.world.flags.linghu_siguo_punished = true;
      const text =
        lang === "en"
          ? "Following the Hengyang uproar, Yue Buqun punishes Linghu Chong to face the cliff in penance atop Mount Hua's Repentance Cliff."
          : "衡阳风波后，岳不群以结交邪派、有违门规为由，罚令狐冲赴华山思过崖面壁思过一年。";
      if (db.nodes.huashan_schism?.status === "dormant") {
        advanceStoryNode(
          save,
          { nodeId: "huashan_schism", status: "brewing", rumor: text, summary: text, tags: ["autonomous", "canon_start"] },
          lang
        );
      } else {
        pushRumor(db, { nodeId: "huashan_schism", time: formatVirtualTime(save.world.time.total_ke, lang), text, pinned: false });
      }
      progressed.push(
        recordAutonomousMilestone(save, db, {
          milestoneId: "m_canon_siguo_penance",
          nodeId: "huashan_schism",
          dayThreshold: SIGUO_PENANCE_START_DAY,
          text,
          lang,
        })
      );
    }
  }

  // Day 180 (0.5 year): Fuwei Escort Crisis
  if (elapsedDays >= 180 && !isDone("m_fuwei")) {
    markDone("m_fuwei");
    if (db.nodes.fuwei_crisis?.status !== "resolved" && !fl.fuwei_saved) {
      const text =
        lang === "en"
          ? "Half a year passes: Yu Canghai raids Fuwei Escort Agency in Fuzhou; the Lin family falls as the Bixie Swordplay rumor engulfs the Jianghu."
          : "半年既过，福州福威镖局无人援手，遭青城派余沧海覆灭，林平之流落江湖，辟邪剑谱之争愈演愈烈。";
      advanceStoryNode(
        save,
        { nodeId: "fuwei_crisis", status: "resolved", outcome: "canon_massacre", rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_fuwei", nodeId: "fuwei_crisis", dayThreshold: 180, text, lang }));
    }
  }

  // Day 360 (1 year): Hengyang Golden Basin
  if (elapsedDays >= 360 && !isDone("m_golden_basin")) {
    markDone("m_golden_basin");
    if (db.nodes.golden_basin?.status !== "resolved" && !fl.liu_qu_saved) {
      const text =
        lang === "en"
          ? "Year 1 concludes: Songshan enforcers storm Liu Zhengfeng's Golden Basin ceremony in Hengyang; Liu and Qu Yang perish together after playing Xiaoao Jianghu."
          : "一年期至，衡阳刘府金盆洗手大会遭嵩山派发难，刘正风与曲洋琴箫绝响共赴黄泉，《笑傲江湖》曲谱流落尘间。";
      advanceStoryNode(
        save,
        { nodeId: "golden_basin", status: "resolved", outcome: "canon_tragedy", rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_golden_basin", nodeId: "golden_basin", dayThreshold: 360, text, lang }));
    }
  }

  // Day 720 (2 years): Mount Hua Schism & Luoyang Cult Intrigue
  if (elapsedDays >= 720 && !isDone("m_huashan_luoyang")) {
    markDone("m_huashan_luoyang");
    if (db.nodes.huashan_schism?.status !== "resolved") {
      const outcome = fl.fuwei_saved ? "yue_exposed" : "yue_plots_bixie";
      const text =
        lang === "en"
          ? "Year 2: Mount Hua's Qi-Sword rift widens; Yue Buqun maneuvers secretly amid Five Mountains politics."
          : outcome === "yue_exposed"
            ? "二年既过，华山岳不群暗夺剑谱不成反露破绽，剑气二宗内争震动五岳。"
            : "二年既过，华山岳不群暗中图谋辟邪剑法，五岳剑派暗流汹涌。";
      advanceStoryNode(
        save,
        { nodeId: "huashan_schism", status: "resolved", outcome, rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_huashan_luoyang", nodeId: "huashan_schism", dayThreshold: 720, text, lang }));
    }
    if (db.nodes.luoyang_melody?.status !== "resolved") {
      const text =
        lang === "en"
          ? "Year 2: Tension between Orthodox sects and the Sun Moon Cult erupts into open skirmishes across Luoyang and the Central Plains."
          : "同年洛阳风声鹤唳，正邪两道矛盾彻底激化，中原各处频发厮杀。";
      advanceStoryNode(
        save,
        { nodeId: "luoyang_melody", status: "resolved", outcome: "zhengmo_war", rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_luoyang_war", nodeId: "luoyang_melody", dayThreshold: 720, text, lang }));
    }
  }

  // Day 1080 (3 years): West Lake Plum Manor
  if (elapsedDays >= 1080 && !isDone("m_meizhuang")) {
    markDone("m_meizhuang");
    const trajectory = resolveWorldTrajectory(save, rng);
    if (db.nodes.meizhuang_prison?.status !== "resolved") {
      const outcome = trajectory === "wuyue_unified" ? "ren_woxing_contained" : "ren_woxing_freed";
      const text =
        lang === "en"
          ? outcome === "ren_woxing_freed"
            ? "Year 3: Xiang Wentian breaches West Lake Plum Manor's dungeon and frees Ren Woxing, shaking the Sun Moon Cult."
            : "Year 3: West Lake Plum Manor remains sealed, preventing Ren Woxing from returning to disrupt the Jianghu."
          : outcome === "ren_woxing_freed"
            ? "三年既过，向问天孤身破开西湖梅庄水牢，任我行脱困重出江湖，魔教内外风云骤变。"
            : "三年既过，西湖梅庄防守森严，任我行仍困地牢未出，正道趁势整军备战。";
      advanceStoryNode(
        save,
        { nodeId: "meizhuang_prison", status: "resolved", outcome, rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_meizhuang", nodeId: "meizhuang_prison", dayThreshold: 1080, text, lang }));
    }
  }

  // Day 1440 (4 years): Songshan Merger & Shaolin Secret
  if (elapsedDays >= 1440 && !isDone("m_songshan_shaolin")) {
    markDone("m_songshan_shaolin");
    const trajectory = resolveWorldTrajectory(save, rng);
    if (db.nodes.songshan_merger?.status !== "resolved") {
      const outcome = trajectory === "wuyue_unified" ? "zuo_merges_wuyue" : "songshan_cleared";
      const text =
        lang === "en"
          ? outcome === "zuo_merges_wuyue"
            ? "Year 4: Zuo Lengchan forces the Five Mountains Sword Sects to merge at Songshan, forging a single formidable sword alliance."
            : "Year 4: The Five Mountains merger at Songshan ends in mutual bloodshed and stalemate."
          : outcome === "zuo_merges_wuyue"
            ? "四年既过，嵩山封禅台五岳并派大典成局，左冷禅力压群雄合并五岳剑派。"
            : "四年既过，嵩山封禅台五岳并派内讧血战收场，五岳元气折损。";
      advanceStoryNode(
        save,
        { nodeId: "songshan_merger", status: "resolved", outcome, rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_songshan", nodeId: "songshan_merger", dayThreshold: 1440, text, lang }));
    }
    if (db.nodes.shaolin_secret?.status !== "resolved") {
      const text =
        lang === "en"
          ? "Year 4: Abbot Fangzheng traces the Sunflower Manual's ominous origin back to the Forbidden Palace."
          : "同年少林寺查证《葵花宝典》残卷渊源，隐约察觉皇城深宫藏有惊世隐患。";
      advanceStoryNode(
        save,
        { nodeId: "shaolin_secret", status: "resolved", outcome: "fangzheng_reveals_palace", rumor: text, summary: text, tags: ["autonomous"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_shaolin", nodeId: "shaolin_secret", dayThreshold: 1440, text, lang }));
    }
  }

  // Day 2160 (6 years): Black Wood Cliff Climax
  if (elapsedDays >= 2160 && !isDone("m_heimuya")) {
    markDone("m_heimuya");
    const trajectory = resolveWorldTrajectory(save, rng);
    if (db.nodes.heimuya_coup?.status !== "resolved") {
      let outcome = "dongfang_secluded";
      let text;
      if (trajectory === "sunmoon_unified") {
        outcome = "sunmoon_ascendant";
        text =
          lang === "en"
            ? "Year 6: The Sun Moon Cult crushes rival expeditions at Black Wood Cliff and launches an all-out conquest of the Jianghu."
            : "六年既过，黑木崖日月神教击退群雄进逼，大举出崖席卷中原武林。";
      } else if (trajectory === "wuyue_unified") {
        outcome = "wuyue_crushes_heimuya";
        text =
          lang === "en"
            ? "Year 6: The unified Five Mountains Sword Sect storms Black Wood Cliff and breaks the Sun Moon Cult's main force."
            : "六年既过，合并后的五岳剑派精锐尽出奇袭黑木崖，重创日月神教主力。";
      } else if (trajectory === "kuihua_apocalypse") {
        outcome = "orthodox_kills_dongfang_defeated";
        text =
          lang === "en"
            ? "Year 6: Shaolin, Wudang, and the Five Mountains unite to slay Dongfang Bubai atop Black Wood Cliff—unwittingly awakening Sunflower Founder Huang Shang in the Forbidden Palace!"
            : "六年既过，少林、武当与五岳正派联手围攻黑木崖，拼死囊死东方不败——却意外惊动皇城深宫数百岁葵花老祖黄裳出世！";
      } else {
        outcome = "dongfang_secluded";
        text =
          lang === "en"
            ? "Year 6: Orthodox and Cult forces bleed each other dry below Black Wood Cliff; Dongfang Bubai withdraws into seclusion as the Jianghu sinks into prolonged fragmentation."
            : "六年既过，黑木崖一战正魔两败俱伤，东方不败深居不出，天下武林陷入漫长混战。";
      }
      advanceStoryNode(
        save,
        { nodeId: "heimuya_coup", status: "resolved", outcome, rumor: text, summary: text, tags: ["autonomous", trajectory] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_heimuya", nodeId: "heimuya_coup", dayThreshold: 2160, text, lang }));
    }
  }

  // Day 3600 (10 years): Decisive World Ending Check (sunmoon / wuyue / kuihua_apocalypse)
  if (elapsedDays >= 3600 && !isDone("m_year10_check")) {
    markDone("m_year10_check");
    const trajectory = resolveWorldTrajectory(save, rng);
    if (trajectory === "kuihua_apocalypse" || (save.world.flags.huang_shang_emerged && !save.world.flags.huang_shang_defeated)) {
      const text =
        lang === "en"
          ? "Year 10: With no hero stepping forward to stop him, Huang Shang marches out of the Forbidden Palace and sweeps every major sect into ruin."
          : "十年期至，天下再无能挡半仙之人，葵花老祖黄裳踏出深宫横扫六大门派，江湖步入灭世浩劫。";
      advanceStoryNode(
        save,
        { nodeId: "palace_finale", status: "resolved", outcome: "kuihua_apocalypse", rumor: text, summary: text, tags: ["autonomous", "world_ending"] },
        lang
      );
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_year10_check", nodeId: "palace_finale", dayThreshold: 3600, text, lang }));
      const ending = finalizeWorldEnding(save, { endingId: "kuihua_apocalypse", lang });
      return { progressed, world_ending: ending, halted: true };
    }
    if (trajectory === "sunmoon_unified") {
      const text =
        lang === "en"
          ? "Year 10: All major orthodox strongholds surrender or seal their mountains. The Sun Moon Cult unifies the entire Jianghu."
          : "十年期至，正道各派或降或封山，日月神教终于一统江湖，天下尽服黑木崖号令。";
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_year10_check", nodeId: "heimuya_coup", dayThreshold: 3600, text, lang }));
      const ending = finalizeWorldEnding(save, { endingId: "sunmoon_unified", lang });
      return { progressed, world_ending: ending, halted: true };
    }
    if (trajectory === "wuyue_unified") {
      const text =
        lang === "en"
          ? "Year 10: Five Mountains banners fly over every martial town as the sword alliance unifies the Jianghu."
          : "十年期至，魔教残余退散，五岳剑派旗帜遍插九州，五岳一统江湖大局已定。";
      progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_year10_check", nodeId: "songshan_merger", dayThreshold: 3600, text, lang }));
      const ending = finalizeWorldEnding(save, { endingId: "wuyue_unified", lang });
      return { progressed, world_ending: ending, halted: true };
    }
    const stalemate10 =
      lang === "en"
        ? "Year 10: A decade passes with no supreme hegemon; fractured sects clash endlessly across the Central Plains."
        : "十年期至，正魔与五岳依旧相互牵制，谁也未能一统天下，江湖纷争不止。";
    progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_year10_check", nodeId: null, dayThreshold: 3600, text: stalemate10, lang }));
  }

  // Day 7200 (20 years): Stalemate continuation
  if (elapsedDays >= 7200 && !isDone("m_year20_stalemate")) {
    markDone("m_year20_stalemate");
    const text =
      lang === "en"
        ? "Year 20: An entire generation of elders passes away or retires, yet the Jianghu remains divided into countless rival houses."
        : "二十年弹指而过，昔年名宿宗师渐次凋零归隐，后起之秀辈出，江湖却仍旧各自为政。";
    progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_year20_stalemate", nodeId: null, dayThreshold: 7200, text, lang }));
  }

  // Day 10800 (30 years): Fractured 30-year ending
  if (elapsedDays >= 10800 && !isDone("m_year30_fractured")) {
    markDone("m_year30_fractured");
    const text =
      lang === "en"
        ? "Year 30 (Qingli Year 31): Thirty years have elapsed—the Jianghu remains a scattered mosaic of feuding sects with no unifying master."
        : "三十年沧海桑田（庆历三十一年），昔日恩怨已成故纸，天下武林却依旧是一盘散沙。";
    progressed.push(recordAutonomousMilestone(save, db, { milestoneId: "m_year30_fractured", nodeId: null, dayThreshold: 10800, text, lang }));
    const ending = finalizeWorldEnding(save, { endingId: "jianghu_fractured_30y", lang });
    return { progressed, world_ending: ending, halted: true };
  }

  return { progressed, world_ending: null, halted: false };
}

export function syncWorldStoryOnTimeAdvance(save, { rng = null, lang = "zh" } = {}) {
  const db = ensureStoryDb(save);
  if (save.world?.flags?.game_ended || db.world_ending) {
    return { progressed: [], world_ending: db.world_ending ?? null, changed: false };
  }
  const { elapsedDays } = getElapsedDaysAndYears(save);
  if (elapsedDays < CANON_START_DAY) {
    return { progressed: [], world_ending: null, changed: false };
  }
  const beforeCount = db.processed_milestones.length;
  const res = advanceAutonomousWorld(save, { rng, lang });
  const changed =
    res.progressed.length > 0 ||
    Boolean(res.world_ending) ||
    db.processed_milestones.length !== beforeCount;
  return {
    progressed: res.progressed,
    world_ending: res.world_ending,
    changed,
  };
}

export function getPlayerAge(save) {
  if (isShushanImmortal(save?.player)) return "—";
  const startAge = Number.isInteger(save?.player?.starting_age) ? save.player.starting_age : 18;
  const { elapsedDays } = getElapsedDaysAndYears(save);
  return startAge + Math.floor(elapsedDays / DAYS_PER_YEAR);
}

/**
 * Evaluate mortal lifespan progression:
 * - Each mortal save has a dynamic lifespan_max in [70, 100].
 * - Past age 70, each elapsed month rolls a mortality chance.
 * - Reaching lifespan_max or age 100 guarantees natural passing and seals the run with an epilogue.
 * - Shushan Sword Immortals are exempt from natural aging.
 */
export function evaluateMortalLifespan(save, { rng = null, lang = "zh" } = {}) {
  if (isShushanImmortal(save?.player)) {
    return { died: false, age: "—", immortal: true };
  }
  if (save.world?.flags?.game_ended || ensureStoryDb(save).world_ending) {
    return { died: false, age: getPlayerAge(save), already_ended: true };
  }

  if (!Number.isInteger(save.player.starting_age)) save.player.starting_age = 18;
  if (!Number.isInteger(save.player.lifespan_max)) {
    save.player.lifespan_max = rng ? rng.int(70, 100, "mortal_lifespan") : 85;
  }
  if (!Number.isInteger(save.player.last_mortality_month)) save.player.last_mortality_month = 0;

  const { elapsedDays } = getElapsedDaysAndYears(save);
  const currentMonthIndex = Math.floor(elapsedDays / DAYS_PER_MONTH);
  const hardCap = 100 + (save.player.lifespan_bonus ?? 0);

  const triggerDeath = (ageAtDeath, cause) => {
    const finalAge = Math.min(hardCap, ageAtDeath);
    const timeStr = formatVirtualTime(save.world?.time, lang);
    const customSummary =
      lang === "en"
        ? `At the age of ${finalAge}, on ${timeStr}, the protagonist peacefully reaches the end of their mortal lifespan.`
        : `岁月不饶人，主角享年 ${finalAge} 岁，于${timeStr}寿元尽终、安然辞世，一生江湖尘缘至此落幕。`;
    const ending = finalizeWorldEnding(save, { endingId: "mortal_lifespan_end", customSummary, lang });
    ending.age_at_death = finalAge;
    ending.death_cause = cause;
    save.world.flags.mortal_died_of_age = true;
    return { died: true, age: finalAge, cause, world_ending: ending };
  };

  for (let m = save.player.last_mortality_month + 1; m <= currentMonthIndex; m += 1) {
    const ageAtMonth = save.player.starting_age + Math.floor((m * DAYS_PER_MONTH) / DAYS_PER_YEAR);
    save.player.last_mortality_month = m;
    if (ageAtMonth >= hardCap) {
      return triggerDeath(hardCap, "age_100_hard_cap");
    }
    if (ageAtMonth >= save.player.lifespan_max) {
      return triggerDeath(ageAtMonth, "lifespan_limit");
    }
    if (ageAtMonth >= 70) {
      const span = Math.max(1, save.player.lifespan_max - 70);
      const progress = Math.min(1, (ageAtMonth - 70) / span);
      const monthlyChance = 0.005 + progress * 0.035;
      const roll = rng ? rng.next("mortal_aging") : Math.random();
      if (roll < monthlyChance) {
        return triggerDeath(ageAtMonth, "monthly_old_age_roll");
      }
    }
  }

  const curAge = getPlayerAge(save);
  if (curAge >= hardCap) {
    return triggerDeath(hardCap, "age_100_hard_cap");
  }
  if (curAge >= save.player.lifespan_max) {
    return triggerDeath(curAge, "lifespan_limit");
  }

  return { died: false, age: curAge };
}

export function addStoryClue(save, { title, detail, nodeId = null, tags = [] }, lang = "zh") {
  const db = ensureStoryDb(save);
  const timeStr = formatVirtualTime(save.world?.time, lang);
  const clue = {
    id: `clue_${db.clues.length + 1}`,
    time: timeStr,
    node_id: nodeId,
    title: String(title).trim().slice(0, 60),
    detail: String(detail).trim().slice(0, 240),
    tags: Array.from(new Set([...(nodeId ? [nodeId] : []), ...tags])),
  };
  db.clues.push(clue);
  return clue;
}

export function createNarrativeItem(save, { rawId, name, desc, nodeId = null }, lang = "zh") {
  const db = ensureStoryDb(save);
  const clean = String(rawId || `token_${Object.keys(db.custom_items).length + 1}`)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_");
  const itemId = clean.startsWith("sb_item_") ? clean : `sb_item_${clean}`;
  const tpl = {
    id: itemId,
    name: { zh: String(name).trim().slice(0, 40), en: String(name).trim().slice(0, 40) },
    desc: { zh: String(desc).trim().slice(0, 200), en: String(desc).trim().slice(0, 200) },
    type: "narrative_token",
    is_quest_item: true,
    undroppable: false,
    price: null,
    sell_price: null,
    node_id: nodeId,
    created_at: formatVirtualTime(save.world?.time, lang),
  };
  db.custom_items[itemId] = tpl;
  return tpl;
}

export function createDynamicQuest(
  save,
  { giverNpcId, title, desc, nodeId = null, rewardSilver = 0, rewardAffinity = 5, rewardSkill = null, questTier = "local_only" },
  lang = "zh"
) {
  const db = ensureStoryDb(save);
  const timeStr = formatVirtualTime(save.world?.time, lang);
  const q = {
    id: `dq_${db.dynamic_quests.length + 1}`,
    giver: giverNpcId,
    quest_tier: questTier,
    title: String(title).trim().slice(0, 60),
    desc: String(desc).trim().slice(0, 240),
    node_id: nodeId,
    status: "active",
    reward_silver: rewardSilver,
    reward_affinity: rewardAffinity,
    reward_skill: rewardSkill,
    created_at: timeStr,
    completed_at: null,
  };
  db.dynamic_quests.push(q);
  return q;
}

export function resolveDynamicQuest(save, { questId, status = "completed", note = null }, lang = "zh") {
  const db = ensureStoryDb(save);
  const q = db.dynamic_quests.find((item) => item.id === questId);
  if (!q) return null;
  const timeStr = formatVirtualTime(save.world?.time, lang);
  q.status = status;
  q.completed_at = timeStr;
  if (status === "completed") {
    if (q.reward_silver > 0) save.player.silver += q.reward_silver;
    if (q.reward_affinity > 0 && save.world.npcs?.[q.giver]) {
      save.world.npcs[q.giver].affinity += q.reward_affinity;
    }
    if (q.reward_skill && !save.player.skills[q.reward_skill]) {
      save.player.skills[q.reward_skill] = { level: 1, progress: 0 };
    }
  }
  db.choices.push({
    id: `choice_${db.choices.length + 1}`,
    time: timeStr,
    node_id: q.node_id,
    summary: note || `${q.title}（${status === "completed" ? "已完成" : "已失败"}）`,
    tags: ["dynamic_quest", q.giver, status],
    impact_nodes: q.node_id && db.nodes[q.node_id] ? [...db.nodes[q.node_id].edges] : [],
  });
  return q;
}
