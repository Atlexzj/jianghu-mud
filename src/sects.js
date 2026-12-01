/**
 * Canonical definitions for the 11 joinable sects in the Xiaoao Jianghu world:
 * - Outer Sect Steward admission (sect_affinity + exp + int + potential)
 * - Sect chores (contribution + exp + sect_affinity)
 * - Outer Steward martial coaching (exp + potential)
 * - Contribution-gated low-tier sect skills
 * - Outer disciple leave-sect (costs sect affinity); Inner disciple permanent lock
 * - High-tier NPC one-shot random secret art consultation (affinity >= 75)
 */

export const SECT_INNER_AFFINITY_MIN = 50;
export const SECT_SECRET_AFFINITY_MIN = 75;
export const SECT_DAILY_CHORE_CAP = 5;
export const SECT_DAILY_COACH_CAP = 3;

export const SECTS = Object.freeze({
  huashan: {
    id: "huashan",
    name: { zh: "华山派", en: "Mount Hua Sect" },
    steward_npc: "steward_huashan",
    room_id: "huashan",
    branch_flag: "joined_huashan",
    org_structure: {
      zh: "掌门统领正气堂，分气宗（紫霞神功）与剑宗（思过崖风清扬一脉），外门管事陆大有司入门杂务。",
      en: "Led from Upright Qi Hall, split between Qi and Sword factions; Outer Steward Lu Dayou manages admissions and chores.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 40, min_int: 15, min_potential: 20 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "huashan_sword", contribution_cost: 30 },
      { skill_id: "huashan_hunyuan_force", contribution_cost: 28 },
      { skill_id: "feiyan_huixiang_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["yue_buqun", "feng_qingyang", "linghu_chong"],
    coach_rewards: { exp: 16, potential: 22, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "kitchen_help", name: { zh: "伙房帮工", en: "Kitchen Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "armory_sort", name: { zh: "整备库房", en: "Armory Inventory" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "herb_garden", name: { zh: "看顾药圃", en: "Tend Herb Garden" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "patrol_gate", name: { zh: "巡视山门", en: "Patrol Mountain Gate" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  hengshan: {
    id: "hengshan",
    name: { zh: "衡山派", en: "Mount Heng Sect" },
    steward_npc: "steward_hengshan",
    room_id: "liu_manor",
    branch_flag: "joined_hengshan",
    org_structure: {
      zh: "五岳南岳衡山派（莫大先生、刘正风一脉），剑法兼融音律，外门管事米为义执掌刘府门下杂务。",
      en: "Southern Mount Heng Sword Sect (Mo Da & Liu Zhengfeng lineage); Outer Steward Mi Weiyi oversees duties at Liu Manor.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 40, min_int: 15, min_potential: 20 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "huifeng_luoyan_sword", contribution_cost: 30 },
      { skill_id: "hengyue_qingyin_force", contribution_cost: 28 },
      { skill_id: "hengshan_yunwu_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["liu_zhengfeng"],
    coach_rewards: { exp: 16, potential: 22, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "kitchen_help", name: { zh: "伙房帮工", en: "Kitchen Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "sheet_music", name: { zh: "整理琴谱", en: "Sort Guqin Scores" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "herb_garden", name: { zh: "看顾药圃", en: "Tend Garden" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "armory_sort", name: { zh: "整备库房", en: "Armory Inventory" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  songshan: {
    id: "songshan",
    name: { zh: "嵩山派", en: "Mount Song Sect" },
    steward_npc: "steward_songshan",
    room_id: "songshan",
    branch_flag: "joined_songshan",
    org_structure: {
      zh: "五岳盟主左冷禅坐镇封禅台，下设十三太保统御诸堂，门规森严如军令，外门管事狄修司考校。",
      en: "Led by Zuo Lengchan and the Thirteen Protectors with strict martial discipline; Outer Steward Di Xiu manages admissions.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 60, min_int: 14, min_potential: 25 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "ziwu_shier_sword", contribution_cost: 35 },
      { skill_id: "songyang_tuna_force", contribution_cost: 30 },
      { skill_id: "junji_steps", contribution_cost: 25 },
    ],
    high_npcs: ["zuo_lengchan", "fei_bin"],
    coach_rewards: { exp: 18, potential: 24, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "armory_sort", name: { zh: "整备库房", en: "Armory Inventory" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "kitchen_help", name: { zh: "伙房帮工", en: "Kitchen Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "drill_yard", name: { zh: "校场点兵", en: "Drill Yard Duty" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
      { id: "patrol_gate", name: { zh: "巡守封禅台", en: "Patrol Platform" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  shaolin: {
    id: "shaolin",
    name: { zh: "少林寺", en: "Shaolin Temple" },
    steward_npc: "steward_shaolin",
    room_id: "shaolin",
    branch_flag: "joined_shaolin",
    org_structure: {
      zh: "方丈方证大师总持，下设达摩院（精研绝技，方生首座）、罗汉堂（武僧演武）、戒律院（执法）、藏经阁（典籍）、药王院、知客院与俗家外门。",
      en: "Abbot Fangzheng oversees Dharma Hall (Master Fangsheng), Arhat Hall, Discipline Hall, Sutra Pavilion, Medicine Hall, and lay-outer disciples.",
    },
    join_requirements: { min_sect_affinity: 15, min_exp: 60, min_int: 16, min_potential: 30 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "shaolin_luohan_quan", contribution_cost: 35 },
      { skill_id: "shaolin_hunyuan_force", contribution_cost: 30 },
      { skill_id: "shaolin_shenfa", contribution_cost: 25 },
    ],
    high_npcs: ["fangzheng", "fangsheng"],
    coach_rewards: { exp: 18, potential: 25, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "kitchen_help", name: { zh: "伙房挑水", en: "Kitchen Water Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "herb_garden", name: { zh: "药王院理药", en: "Tend Medicine Hall Herbs" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "copy_sutras", name: { zh: "藏经阁抄经", en: "Copy Sutras in Pavilion" }, contribution: 14, exp: 8, jingli_cost: 8, ke_cost: 2 },
      { id: "armory_sort", name: { zh: "戒律院整备", en: "Organize Discipline Armory" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
      { id: "luohan_drill", name: { zh: "罗汉堂演武", en: "Arhat Hall Drill" }, contribution: 16, exp: 10, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  sunmoon: {
    id: "sunmoon",
    name: { zh: "日月神教", en: "Sun Moon Cult" },
    steward_npc: "steward_sunmoon",
    room_id: "heimuya",
    branch_flag: "joined_sunmoon",
    org_structure: {
      zh: "教主统御成德殿，下设光明左右使（向问天）、圣姑（任盈盈）、十大长老及青龙白虎诸堂，外门管事桑三娘司考校。",
      en: "Grand Altar at Black Wood Cliff with Left/Right Envoys (Xiang Wentian), Saintess (Ren Yingying), and Ten Elders; Sang Sanniang oversees outer admissions.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 60, min_int: 15, min_potential: 25 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "heifeng_blade", contribution_cost: 35 },
      { skill_id: "sunmoon_juqi_force", contribution_cost: 30 },
      { skill_id: "heifeng_lueying_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["ren_woxing", "xiang_wentian", "ren_yingying", "dongfang_bubai"],
    coach_rewards: { exp: 18, potential: 25, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "armory_sort", name: { zh: "整备军械", en: "Sort Armory" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "herb_garden", name: { zh: "照料药房", en: "Tend Apothecary" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "kitchen_help", name: { zh: "伙房帮工", en: "Kitchen Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "patrol_gate", name: { zh: "巡守黑木崖", en: "Patrol Cliff" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  wudang: {
    id: "wudang",
    name: { zh: "武当派", en: "Mount Wudang Sect" },
    steward_npc: "steward_wudang",
    room_id: "wudang",
    branch_flag: "joined_wudang",
    org_structure: {
      zh: "承张三丰与武当七侠道统，以紫霄宫与真武大殿为核心；冲虚道长掌门，下设道门嫡传与俗家外门，外门管事清虚道长司入门早课。",
      en: "Descended from Zhang Sanfeng and the Seven Heroes of Wudang; centered on Zixiao Palace under Abbot Chongxu, with Taoist Qingxu managing outer disciples.",
    },
    join_requirements: { min_sect_affinity: 15, min_exp: 60, min_int: 16, min_potential: 30 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "wudang_rouyun_sword", contribution_cost: 35 },
      { skill_id: "wudang_chunyang_force", contribution_cost: 30 },
      { skill_id: "wudang_zongyun_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["chongxu"],
    coach_rewards: { exp: 18, potential: 25, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "zixiao_chant", name: { zh: "紫霄宫早课", en: "Zixiao Morning Chant" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "zhenwu_sweep", name: { zh: "清扫真武殿", en: "Sweep Zhenwu Hall" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "alchemy_furnace", name: { zh: "丹房看炉", en: "Tend Alchemy Furnace" }, contribution: 14, exp: 8, jingli_cost: 10, ke_cost: 2 },
      { id: "patrol_gate", name: { zh: "巡值山门", en: "Patrol Mountain Gate" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  gaibang: {
    id: "gaibang",
    name: { zh: "丐帮", en: "Beggar Sect" },
    steward_npc: "steward_gaibang",
    room_id: "junshan",
    branch_flag: "joined_gaibang",
    org_structure: {
      zh: "承洪七公、黄蓉一脉，以君山为总舵，以“一至九袋”定尊卑，内分净衣、污衣两派并设传功/执法长老；解风帮主坐镇，陈九袋司外门。",
      en: "Inheriting the Hong Qigong & Huang Rong lineage at Junshan HQ, ranked 1-to-9 pouches across Clean-Clothes & Dirty-Clothes factions under Chief Xie Feng.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 50, min_int: 14, min_potential: 25 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "lianhua_zhang", contribution_cost: 30 },
      { skill_id: "gaibang_hunyuan_force", contribution_cost: 28 },
      { skill_id: "xiaoyaoyou_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["xie_feng"],
    coach_rewards: { exp: 17, potential: 24, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "branch_dispatch", name: { zh: "分舵传讯", en: "Branch Messenger Duty" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "soup_alms", name: { zh: "济贫施粥", en: "Distribute Alms Soup" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "faction_patrol", name: { zh: "净污巡堂", en: "Factions Hall Watch" }, contribution: 14, exp: 8, jingli_cost: 10, ke_cost: 2 },
      { id: "staff_drill", name: { zh: "演武练棒", en: "Staff Yard Drill" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  wudu: {
    id: "wudu",
    name: { zh: "五毒教（五仙教）", en: "Five-Venom (Five-Immortal) Sect" },
    steward_npc: "steward_wudu",
    room_id: "wuduling",
    branch_flag: "joined_wudu",
    org_structure: {
      zh: "承《碧血剑》何铁手苗疆传统，奉蛇蜈蝎蛛蟾“五圣”，设教主、左右护法与诸部教众（《笑傲》时期依附日月神教圣姑）；蓝凤凰任教主，何护法司外门。",
      en: "Heir to He Tieshou's Miao frontier lineage venerating the Five Sacred Creatures under Chief Lan Fenghuang (allied to Ren Yingying); Protector He oversees outer trials.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 50, min_int: 15, min_potential: 25 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "wudu_whip", contribution_cost: 30 },
      { skill_id: "wudu_baicao_force", contribution_cost: 28 },
      { skill_id: "lingshe_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["lan_fenghuang"],
    coach_rewards: { exp: 17, potential: 24, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "feed_gu", name: { zh: "五圣饲蛊", en: "Tend Five-Sacred Gu" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "venom_herbs", name: { zh: "采摘毒草", en: "Gather Venom Herbs" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "brew_wubao", name: { zh: "酿五宝酒", en: "Brew Five-Treasure Wine" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "patrol_stockade", name: { zh: "苗寨巡防", en: "Patrol Miao Stockade" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  beiyue_hengshan: {
    id: "beiyue_hengshan",
    name: { zh: "北岳恒山派", en: "Mount Heng (North) Sect" },
    steward_npc: "steward_beiyue",
    room_id: "beiyue_hengshan",
    branch_flag: "joined_beiyue_hengshan",
    org_structure: {
      zh: "五岳剑派之北岳恒山，定闲、定逸、定静三定师太主掌见性峰白云庵，收女尼亦收俗家外门弟子，仪和司外门杂务。",
      en: "Northern Mount Heng Sword Sect led by Abbess Dingxian and her two sisters at Jianxing Peak; admits both nuns and lay-outer disciples via Yihe.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 45, min_int: 15, min_potential: 20 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "hengshan_wanfa_sword", contribution_cost: 30 },
      { skill_id: "baiyun_chanxin_force", contribution_cost: 28 },
      { skill_id: "hengshan_fuyun_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["dingxian"],
    coach_rewards: { exp: 16, potential: 22, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "herb_garden", name: { zh: "炼制天香胶", en: "Prepare Tianxiang Salve" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "kitchen_help", name: { zh: "斋堂帮工", en: "Nunnery Kitchen Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "copy_sutras", name: { zh: "晨钟诵经", en: "Morning Bell & Sutra" }, contribution: 12, exp: 7, jingli_cost: 8, ke_cost: 2 },
      { id: "patrol_gate", name: { zh: "见性峰巡山", en: "Patrol Jianxing Peak" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
  taishan: {
    id: "taishan",
    name: { zh: "东岳泰山派", en: "Mount Tai Sect" },
    steward_npc: "steward_taishan",
    room_id: "taishan",
    branch_flag: "joined_taishan",
    org_structure: {
      zh: "五岳剑派之东岳泰山，玉皇顶松风观天门道人掌门，下设天、玉诸辈道人与俗家弟子，迟百城司外门考核。",
      en: "Eastern Mount Tai Sword Sect at Jade Emperor Peak under Taoist Tianmen; Chi Baicheng oversees outer admissions and duties.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 45, min_int: 15, min_potential: 20 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "taishan_sword", contribution_cost: 30 },
      { skill_id: "dongyue_daoxin_force", contribution_cost: 28 },
      { skill_id: "dengfeng_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["tianmen"],
    coach_rewards: { exp: 16, potential: 22, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "bends_patrol", name: { zh: "巡值十八盘", en: "Patrol Eighteen Bends" }, contribution: 14, exp: 8, jingli_cost: 10, ke_cost: 2 },
      { id: "kitchen_help", name: { zh: "道观火工", en: "Abbey Kitchen Duty" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "armory_sort", name: { zh: "整备剑架", en: "Maintain Sword Racks" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "stele_clean", name: { zh: "拂拭摩崖碑", en: "Clean Cliff Steles" }, contribution: 13, exp: 8, jingli_cost: 10, ke_cost: 2 },
    ],
  },
  qingcheng: {
    id: "qingcheng",
    name: { zh: "青城派", en: "Qingcheng Sect" },
    steward_npc: "steward_qingcheng",
    room_id: "qingcheng",
    branch_flag: "joined_qingcheng",
    org_structure: {
      zh: "川西松风观掌门余沧海统领，下设青城四秀（侯人英、洪人雄等）及外门弟子，门风狠辣重实用；侯人英司外门。",
      en: "Sichuan's Pine-Wind Temple Sect led by Yu Canghai and the 'Four Talents of Qingcheng'; Hou Renying manages outer admissions.",
    },
    join_requirements: { min_sect_affinity: 10, min_exp: 45, min_int: 15, min_potential: 20 },
    leave_affinity_cost: 15,
    low_skills: [
      { skill_id: "songfeng_sword", contribution_cost: 30 },
      { skill_id: "songfeng_daoyin_force", contribution_cost: 28 },
      { skill_id: "wuying_huanjiao_dodge", contribution_cost: 25 },
    ],
    high_npcs: ["yu_canghai"],
    coach_rewards: { exp: 16, potential: 22, jingli_cost: 10, ke_cost: 2 },
    chores: [
      { id: "sword_drill", name: { zh: "松林练剑", en: "Pine-Woods Sword Drill" }, contribution: 13, exp: 8, jingli_cost: 10, ke_cost: 2 },
      { id: "armory_sort", name: { zh: "整备暗器库", en: "Sort Dagger Armory" }, contribution: 12, exp: 7, jingli_cost: 10, ke_cost: 2 },
      { id: "kitchen_help", name: { zh: "道观杂役", en: "Temple Chores" }, contribution: 10, exp: 6, jingli_cost: 8, ke_cost: 2 },
      { id: "scout_road", name: { zh: "巡山哨探", en: "Mountain Scout Watch" }, contribution: 15, exp: 9, jingli_cost: 12, ke_cost: 3 },
    ],
  },
});

export function createInitialSectState() {
  return {
    sect_id: null,
    rank: "none", // "none" | "outer" | "inner"
    locked: false,
    master_npc: null,
    contribution: 0,
    daily_chores: 0,
    daily_coach: 0,
    day_index: 0,
  };
}

export function createInitialSectAffinity() {
  const map = {};
  for (const id of Object.keys(SECTS)) {
    map[id] = 0;
  }
  return map;
}

export function ensureSectData(save, dayIndex = 0) {
  if (!save.player.sect_state || typeof save.player.sect_state !== "object") {
    save.player.sect_state = createInitialSectState();
  }
  if (!save.world.sect_affinity || typeof save.world.sect_affinity !== "object") {
    save.world.sect_affinity = createInitialSectAffinity();
  }
  for (const id of Object.keys(SECTS)) {
    if (typeof save.world.sect_affinity[id] !== "number") {
      save.world.sect_affinity[id] = 0;
    }
  }
  if (save.player.sect_state.day_index !== dayIndex) {
    save.player.sect_state.day_index = dayIndex;
    save.player.sect_state.daily_chores = 0;
    save.player.sect_state.daily_coach = 0;
  }
  return save.player.sect_state;
}

export function findSectByRoom(roomId) {
  for (const sect of Object.values(SECTS)) {
    if (sect.room_id === roomId) return sect;
  }
  return null;
}

export function isFormalSectHighNpc(npcTpl) {
  if (!npcTpl || !npcTpl.sect_id || npcTpl.is_sect_steward) return false;
  const sect = SECTS[npcTpl.sect_id];
  return Boolean(sect && sect.high_npcs.includes(npcTpl.id));
}
