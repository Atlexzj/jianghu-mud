import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, SoftError } from "../errors.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { ensureSectData, isFormalSectHighNpc, SECTS } from "../sects.js";
import { clampImmortalHp, isShushanImmortal } from "../shushan.js";
import { persistSave } from "../storage.js";
import { createEmptySandboxUsage, formatVirtualTime, KE_PER_DAY } from "../time.js";

export const STORY_BRANCH_FLAGS = Object.freeze({
  fuwei_saved: {
    zh: "福威镖局免遭灭门（岳不群失去暗夺剑谱之机，皇城深宫布局受挫）",
    en: "Fuwei Escort saved (Yue Buqun weakened, Imperial Palace scheme disrupted)",
  },
  liu_qu_saved: {
    zh: "衡阳金盆洗手保住刘曲二人（任盈盈感念赠药，嵩山左冷禅受挫）",
    en: "Liu Zhengfeng & Qu Yang saved (Ren Yingying grateful, Zuo Lengchan weakened)",
  },
  yue_exposed: {
    zh: "岳不群伪君子面目败露（华山变局，皇城深宫暗棋折损）",
    en: "Yue Buqun's hypocrisy exposed (Imperial Palace scheme disrupted)",
  },
  meizhuang_cleared: {
    zh: "西湖梅庄地牢破局（任我行重出江湖，黑木崖东方不败受牵制）",
    en: "Plum Manor dungeon cleared (Ren Woxing freed, Dongfang Bubai weakened)",
  },
  songshan_cleared: {
    zh: "嵩山五岳并派之局破解（左冷禅野心受挫，皇城深宫暗棋折损）",
    en: "Mount Song merger foiled (Imperial Palace scheme disrupted)",
  },
  palace_unlocked: {
    zh: "查明皇城深宫秘道与密令（解锁皇城深宫大内，可直面幕后黑手）",
    en: "Forbidden Palace access unlocked via narrative breakthrough",
  },
  siguo_cave_found: {
    zh: "发现华山思过崖后洞秘密（解锁思过崖秘洞，隐世前辈风清扬现身）",
    en: "Discovered the hidden cavern behind Repentance Cliff (unlocks secret cave & reveals Feng Qingyang)",
  },
  xiangyang_lane_unlocked: {
    zh: "获知福州向阳巷林家老宅秘密（解锁向阳巷老宅入口）",
    en: "Learned the secret of the Lin family's Xiangyang Lane old house (unlocks entrance)",
  },
  lin_pingzhi_rescued: {
    zh: "衡阳截杀塞外头陀木高峰救下林平之（林平之感激告知向阳巷老宅秘密）",
    en: "Rescued Lin Pingzhi from Mu Gaofeng in Hengyang (unlocks Xiangyang Lane Old House)",
  },
  huiyan_yilin_saved: {
    zh: "衡阳回雁楼力挫田伯光护下恒山仪琳（赢得仪琳、定闲师太与令狐冲敬重）",
    en: "Saved Hengshan nun Yilin from Tian Boguang at Huiyan Pavilion",
  },
  linghu_siguo_punished: {
    zh: "令狐冲被罚上华山思过崖面壁思过（若非同伴将自动迁往思过崖）",
    en: "Linghu Chong sent to Mount Hua's Repentance Cliff for penance",
  },
  luzhu_qin_met: {
    zh: "洛阳绿竹巷闻琴识圣姑任盈盈（开启绿竹巷正魔线与五霸冈线索）",
    en: "Met Saintess Ren Yingying in Luoyang's Green Bamboo Lane through music",
  },
  ren_woxing_freed: {
    zh: "西湖梅庄湖底水牢救出任我行（任我行重出江湖，触发少林与黑木崖连锁）",
    en: "Freed Ren Woxing from West Lake Plum Manor's subterranean dungeon",
  },
  shaolin_siege_started: {
    zh: "群雄齐聚少林寺围攻任我行（少林三战一触即发）",
    en: "Martial world converges on Shaolin Temple to besiege Ren Woxing (Three Duels begin)",
  },
  shaolin_three_duels: {
    zh: "少林寺三战破局救出任盈盈（化解正魔血劫，削弱终局黄裳）",
    en: "Resolved the Three Duels at Shaolin Temple and rescued Ren Yingying",
  },
  hengshan_abbot_entrust: {
    zh: "恒山悬空寺定闲师太托付重任（获恒山全派信任，削弱嵩山左冷禅并派气焰）",
    en: "Abbess Dingxian entrusts Northern Hengshan's future to you (weakens Zuo Lengchan)",
  },
  heimuya_assault: {
    zh: "合攻黑木崖成德殿与绣楼大战东方不败（群雄联手总攻，削弱东方不败）",
    en: "Joint assault on Black Wood Cliff against Dongfang Bubai (weakens Dongfang Bubai)",
  },
  joined_sunmoon: {
    zh: "投身日月神教（魔教），获黑木崖身份，可争夺教主之位或借魔教之力抗衡大内",
    en: "Joined Sun Moon Cult (Demon Cult), gaining faction standing at Black Wood Cliff",
  },
  joined_shaolin: {
    zh: "拜入少林寺，得方证大师器重与正道声望",
    en: "Joined Shaolin Temple under Abbot Fangzheng with orthodox prestige",
  },
  joined_songshan: {
    zh: "加入嵩山派，跻身五岳盟主嫡系势力",
    en: "Joined Mount Song Sect",
  },
  joined_huashan: {
    zh: "拜入华山派，介入气宗剑宗之争",
    en: "Joined Mount Hua Sect",
  },
  joined_hengshan: {
    zh: "拜入南岳衡山派，承袭五神剑脉",
    en: "Joined Southern Mount Heng Sect",
  },
  joined_wudang: {
    zh: "拜入武当派，跻身道门太极正宗",
    en: "Joined Mount Wudang Sect",
  },
  joined_gaibang: {
    zh: "加入天下第一大帮丐帮，领袋行走江湖",
    en: "Joined the Beggar Sect at Junshan HQ",
  },
  joined_wudu: {
    zh: "加入苗疆五毒教（五仙教），通晓五圣蛊毒奇门",
    en: "Joined the Miao Five-Venom (Five-Immortal) Sect",
  },
  joined_beiyue_hengshan: {
    zh: "拜入北岳恒山派，共护见性峰白云庵",
    en: "Joined Northern Mount Heng Sect",
  },
  joined_taishan: {
    zh: "拜入东岳泰山派，恪守玉皇顶松风道统",
    en: "Joined Mount Tai Sect",
  },
  joined_qingcheng: {
    zh: "投身四川青城派，修习松风剑与摧心掌",
    en: "Joined Mount Qingcheng Sect",
  },
  songshan_usurped: {
    zh: "踢掉并取代左冷禅，自任嵩山派掌门",
    en: "Ousted Zuo Lengchan and claimed leadership as Mount Song Sect Master",
  },
  wuyue_merged_player: {
    zh: "由玩家主导合并五岳剑派，号令五岳剑派总盟主",
    en: "Merged the Five Mountains Sword Sects under the player's command as Grand Alliance Leader",
  },
});

const RESERVED_FLAGS = new Set([
  "boss_defeated",
  "temple_intel_known",
  "temple_intel_used",
  "shushan_immortal",
  "dongfang_defeated",
  "huang_shang_defeated",
  "game_cleared",
]);

const LOCKED_MOVE_NPCS = new Set(["bandit_boss", "huang_shang"]);

function parseIntArg(raw, name) {
  const n = Number(raw);
  if (!Number.isInteger(n)) {
    throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid integer for --${name}: '${raw}'.`);
  }
  return n;
}

export function handleEventEffect({ flags, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot apply sandbox event-effect during combat.",
      "Finish or flee combat first."
    );
  }
  if (!config.enable_sandbox_effects) {
    throw new SoftError(
      ERROR_CODES.FEATURE_DISABLED,
      "Sandbox effects (event-effect) are disabled in config.json."
    );
  }

  const hasAny =
    flags.silver !== undefined ||
    flags.hp !== undefined ||
    flags.neili !== undefined ||
    flags.affinity !== undefined ||
    flags["sect-affinity"] !== undefined ||
    flags.flag !== undefined ||
    flags.branch !== undefined ||
    flags["move-npc"] !== undefined ||
    flags.sect !== undefined ||
    flags.title !== undefined ||
    flags["reveal-immortal"] !== undefined ||
    flags.relation !== undefined;

  if (!hasAny) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "At least one effect option (--silver, --hp, --neili, --affinity, --flag, --branch, --move-npc) is required.",
      "Use: event-effect [--silver <n>] [--hp <n>] [--neili <n>] [--affinity <npc:n>] [--flag <k=v>] [--branch <branch_id>] [--move-npc <npc:room>] [--note <text>]"
    );
  }

  const dayIndex = Math.floor((save.world.time?.total_ke ?? 0) / KE_PER_DAY);
  if (!save.world.sandbox_daily_usage || save.world.sandbox_daily_usage.day_index !== dayIndex) {
    save.world.sandbox_daily_usage = createEmptySandboxUsage(dayIndex);
  }
  const usage = save.world.sandbox_daily_usage;
  const caps = config.sandbox_daily_caps;

  const silverDelta = flags.silver !== undefined ? parseIntArg(flags.silver, "silver") : 0;
  const hpDelta = flags.hp !== undefined ? parseIntArg(flags.hp, "hp") : 0;
  const neiliDelta = flags.neili !== undefined ? parseIntArg(flags.neili, "neili") : 0;

  if (silverDelta > 0 && usage.silver_gain + silverDelta > caps.max_silver_gain) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox silver gain cap (${caps.max_silver_gain}) exceeded.`
    );
  }
  if (silverDelta < 0 && usage.silver_loss + Math.abs(silverDelta) > caps.max_silver_loss) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox silver loss cap (${caps.max_silver_loss}) exceeded.`
    );
  }
  if (hpDelta !== 0 && usage.hp_change + Math.abs(hpDelta) > caps.max_hp_change) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox cumulative HP change cap (${caps.max_hp_change}) exceeded.`
    );
  }
  if (neiliDelta !== 0 && usage.neili_change + Math.abs(neiliDelta) > caps.max_neili_change) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox cumulative Neili change cap (${caps.max_neili_change}) exceeded.`
    );
  }

  let affNpc = null;
  let affDelta = 0;
  if (flags.affinity !== undefined) {
    const parts = String(flags.affinity).split(":");
    if (parts.length !== 2) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid --affinity format.", "Use: --affinity <npc_id:n>");
    }
    affNpc = parts[0];
    affDelta = parseIntArg(parts[1], "affinity");
    if (!save.world.npcs?.[affNpc]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown NPC '${affNpc}'.`);
    }
    const prevUsed = usage.affinity_by_npc?.[affNpc] ?? 0;
    if (prevUsed + Math.abs(affDelta) > caps.max_affinity_change) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `Daily affinity change cap (${caps.max_affinity_change}) exceeded for '${affNpc}'.`
      );
    }
  }

  let sectAffId = null;
  let sectAffDelta = 0;
  if (flags["sect-affinity"] !== undefined) {
    const parts = String(flags["sect-affinity"]).split(":");
    if (parts.length !== 2) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid --sect-affinity format.", "Use: --sect-affinity <sect_id:n>");
    }
    sectAffId = parts[0].trim();
    sectAffDelta = parseIntArg(parts[1], "sect-affinity");
    if (!SECTS[sectAffId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown sect '${sectAffId}'.`, `Valid sects: ${Object.keys(SECTS).join(", ")}`);
    }
  }

  let flagKey = null;
  let flagVal = null;
  if (flags.flag !== undefined) {
    const eqIdx = String(flags.flag).indexOf("=");
    if (eqIdx <= 0) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid --flag format.", "Use: --flag key=value");
    }
    const rawKey = String(flags.flag).slice(0, eqIdx).trim();
    const rawVal = String(flags.flag).slice(eqIdx + 1).trim();
    if (RESERVED_FLAGS.has(rawKey) || rawKey.startsWith("quest_") || Object.prototype.hasOwnProperty.call(STORY_BRANCH_FLAGS, rawKey)) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `Flag '${rawKey}' cannot be overwritten via --flag. Use --branch for story branches.`,
        "Story branches: --branch <fuwei_saved|liu_qu_saved|yue_exposed|meizhuang_cleared|songshan_cleared|palace_unlocked>"
      );
    }
    flagKey = rawKey.startsWith("sb_") ? rawKey : `sb_${rawKey}`;
    flagVal = rawVal === "true" ? true : rawVal === "false" ? false : rawVal;
  }

  let branchId = null;
  if (flags.branch !== undefined) {
    const candidate = String(flags.branch).trim();
    if (!Object.prototype.hasOwnProperty.call(STORY_BRANCH_FLAGS, candidate)) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `Invalid or non-bridgeable story branch '${candidate}'.`,
        `Allowed --branch values: ${Object.keys(STORY_BRANCH_FLAGS).join(", ")}`
      );
    }
    const fl = save.world.flags || {};
    const qingshuiUnlocked = Boolean(fl.boss_defeated);
    const hiddenOrLateBranches = new Set([
      "siguo_cave_found",
      "xiangyang_lane_unlocked",
      "lin_pingzhi_rescued",
      "shaolin_siege_started",
      "shaolin_three_duels",
      "heimuya_assault",
      "palace_unlocked",
    ]);
    if (hiddenOrLateBranches.has(candidate) && !qingshuiUnlocked) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `Story branch '${candidate}' cannot be bridged before leaving Qingshui Town (defeat bandit_boss first).`,
        "Complete Qingshui Town first to keep the Xiaoao Jianghu progression grounded."
      );
    }
    if (
      (candidate === "shaolin_siege_started" || candidate === "shaolin_three_duels") &&
      !fl.ren_woxing_freed &&
      !fl.meizhuang_cleared
    ) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `Story branch '${candidate}' requires freeing Ren Woxing or clearing Plum Manor (meizhuang_cleared/ren_woxing_freed) first.`,
        "Follow the Xiaoao Jianghu playbook: resolve Plum Manor before triggering the Shaolin siege."
      );
    }
    if (
      candidate === "heimuya_assault" &&
      !fl.ren_woxing_freed &&
      !fl.meizhuang_cleared &&
      !fl.shaolin_three_duels
    ) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "Story branch 'heimuya_assault' requires Plum Manor or Shaolin progression first.",
        "Advance Plum Manor (meizhuang_cleared/ren_woxing_freed) or Shaolin Three Duels before launching the Black Wood Cliff assault."
      );
    }
    if (
      candidate === "palace_unlocked" &&
      !fl.dongfang_defeated &&
      !fl.huang_shang_emerged &&
      !fl.palace_clue_known &&
      !fl.yue_exposed &&
      !isShushanImmortal(save.player)
    ) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "Cannot unlock the Imperial Palace ('palace_unlocked') before conquering Black Wood Cliff or uncovering the Sunflower origin.",
        "Defeat Dongfang Bubai or expose Yue Buqun and consult Abbot Fangzheng first."
      );
    }
    branchId = candidate;
  }

  let moveNpcId = null;
  let moveRoomId = null;
  if (flags["move-npc"] !== undefined) {
    const parts = String(flags["move-npc"]).split(":");
    if (parts.length !== 2) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid --move-npc format.", "Use: --move-npc <npc_id:room_id>");
    }
    moveNpcId = parts[0].trim();
    moveRoomId = parts[1].trim();
    if (!save.world.npcs?.[moveNpcId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown NPC '${moveNpcId}'.`);
    }
    if (LOCKED_MOVE_NPCS.has(moveNpcId)) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `Boss NPC '${moveNpcId}' is anchored to its gate/finale location and cannot be relocated via --move-npc.`
      );
    }
    if (moveNpcId === "feng_qingyang" && !save.world.flags?.siguo_cave_found) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "Hidden elder 'feng_qingyang' cannot be relocated before Repentance Cliff Secret Cave (siguo_cave_found) is discovered.",
        "Discover Siguo Cliff Secret Cave via 'look --search' or high-affinity Linghu Chong drinking first."
      );
    }
    if (!worldData.roomsById?.[moveRoomId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown room '${moveRoomId}'.`);
    }
  }

  // Apply all validated mutations
  const player = save.player;
  const immortal = isShushanImmortal(player);
  const lang = save.meta.lang === "en" ? "en" : "zh";
  if (silverDelta !== 0) {
    player.silver = Math.max(0, player.silver + silverDelta);
    if (silverDelta > 0) usage.silver_gain += silverDelta;
    else usage.silver_loss += Math.abs(silverDelta);
  }
  if (hpDelta !== 0) {
    if (immortal && hpDelta < 0) {
      player.stats.hp = clampImmortalHp(player, player.stats.hp + hpDelta);
    } else {
      player.stats.hp = Math.max(1, Math.min(player.stats.hp_max, player.stats.hp + hpDelta));
    }
    usage.hp_change += Math.abs(hpDelta);
  }
  if (neiliDelta !== 0) {
    player.stats.neili = Math.max(0, Math.min(player.stats.neili_max, player.stats.neili + neiliDelta));
    usage.neili_change += Math.abs(neiliDelta);
  }
  ensureSectData(save, dayIndex);
  if (affNpc && affDelta !== 0) {
    save.world.npcs[affNpc].affinity += affDelta;
    if (!usage.affinity_by_npc) usage.affinity_by_npc = {};
    usage.affinity_by_npc[affNpc] = (usage.affinity_by_npc[affNpc] ?? 0) + Math.abs(affDelta);
    const affTpl = worldData.npcsById?.[affNpc];
    if (affTpl?.sect_id && SECTS[affTpl.sect_id]) {
      const ripple = Math.trunc(affDelta / 2);
      if (ripple !== 0) {
        save.world.sect_affinity[affTpl.sect_id] = (save.world.sect_affinity[affTpl.sect_id] ?? 0) + ripple;
      }
    }
  }
  if (sectAffId && sectAffDelta !== 0) {
    save.world.sect_affinity[sectAffId] = (save.world.sect_affinity[sectAffId] ?? 0) + sectAffDelta;
  }
  if (flagKey) {
    save.world.flags[flagKey] = flagVal;
  }
  let branchRipple = null;
  if (branchId) {
    save.world.flags[branchId] = true;
    save.world.flags[`gm_bridged_${branchId}`] = true;
    if (branchId === "lin_pingzhi_rescued") {
      save.world.flags.xiangyang_lane_unlocked = true;
    } else if (branchId === "ren_woxing_freed") {
      save.world.flags.meizhuang_cleared = true;
    } else if (branchId === "linghu_siguo_punished") {
      const lhc = save.world.npcs?.linghu_chong;
      if (lhc && lhc.alive && !lhc.is_companion && lhc.room_id === "hengyang") {
        lhc.room_id = "siguo_cliff";
      }
    }
    branchRipple = STORY_BRANCH_FLAGS[branchId][lang] ?? STORY_BRANCH_FLAGS[branchId].zh;
  }
  if (moveNpcId && moveRoomId) {
    save.world.npcs[moveNpcId].room_id = moveRoomId;
  }
  let updatedSect = null;
  let updatedTitle = null;
  if (flags.sect !== undefined) {
    updatedSect = String(flags.sect).trim().slice(0, 30);
    if (updatedSect) player.sect = updatedSect;
  }
  if (flags.title !== undefined) {
    updatedTitle = String(flags.title).trim().slice(0, 30);
    if (updatedTitle) player.faction_title = updatedTitle;
  }
  let revealedNpc = null;
  if (flags["reveal-immortal"] !== undefined) {
    const targetNpc = String(flags["reveal-immortal"]).trim();
    if (!save.world.npcs?.[targetNpc]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown NPC '${targetNpc}' for --reveal-immortal.`);
    }
    save.world.npcs[targetNpc].knows_immortal = true;
    revealedNpc = targetNpc;
  }

  let relationUpdate = null;
  if (flags.relation !== undefined) {
    const parts = String(flags.relation).split(":");
    if (parts.length !== 2) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Invalid --relation format.",
        "Use: --relation <npc_id:friend|ally|companion|inner_disciple|dismiss>"
      );
    }
    const relNpc = parts[0].trim();
    const relRole = parts[1].trim();
    const npcState = save.world.npcs?.[relNpc];
    const npcTpl = worldData.npcsById?.[relNpc];
    if (!npcState || !npcTpl) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown NPC '${relNpc}' for --relation.`);
    }
    const validRoles = new Set(["friend", "ally", "companion", "inner_disciple", "dismiss"]);
    if (!validRoles.has(relRole)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid relation role '${relRole}'.`,
        "Use: friend | ally | companion | inner_disciple | dismiss"
      );
    }
    const aff = npcState.affinity ?? 0;
    const isHighTier = (npcTpl.rumor_scope ?? "local_only") !== "local_only";
    if (relRole === "friend" && aff < 15) {
      throw new SoftError(ERROR_CODES.SANDBOX_CAP_EXCEEDED, `Requires affinity >= 15 to become friends with '${relNpc}' (have ${aff}).`);
    }
    if (relRole === "ally" && aff < 35) {
      throw new SoftError(ERROR_CODES.SANDBOX_CAP_EXCEEDED, `Requires affinity >= 35 for '${relNpc}' to become your ally (have ${aff}).`);
    }
    if (relRole === "companion") {
      if (!isHighTier || LOCKED_MOVE_NPCS.has(relNpc)) {
        throw new SoftError(ERROR_CODES.RESERVED_FLAG_FORBIDDEN, `NPC '${relNpc}' cannot be recruited as a Jianghu companion.`);
      }
      if (aff < 60) {
        throw new SoftError(ERROR_CODES.SANDBOX_CAP_EXCEEDED, `Requires affinity >= 60 to recruit '${relNpc}' as a companion (have ${aff}).`);
      }
      npcState.is_companion = true;
      npcState.relation = "companion";
      npcState.room_id = player.room_id;
    } else if (relRole === "inner_disciple") {
      if (!isHighTier || LOCKED_MOVE_NPCS.has(relNpc)) {
        throw new SoftError(ERROR_CODES.RESERVED_FLAG_FORBIDDEN, `NPC '${relNpc}' cannot accept an inner disciple.`);
      }
      if (aff < 50) {
        throw new SoftError(ERROR_CODES.SANDBOX_CAP_EXCEEDED, `Requires affinity >= 50 for '${relNpc}' to accept you as an inner disciple (have ${aff}).`);
      }
      const curSectState = ensureSectData(save, dayIndex);
      if (isFormalSectHighNpc(npcTpl)) {
        const targetSect = SECTS[npcTpl.sect_id];
        if (curSectState.locked && curSectState.sect_id && curSectState.sect_id !== targetSect.id) {
          throw new SoftError(
            ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
            `Already a sworn inner disciple of '${curSectState.sect_id}'; cannot switch sects.`
          );
        }
        curSectState.sect_id = targetSect.id;
        curSectState.rank = "inner";
        curSectState.locked = true;
        curSectState.master_npc = relNpc;
        player.sect = targetSect.name[lang] ?? targetSect.name.zh;
        player.faction_title = lang === "en" ? `${targetSect.name.en} Inner Disciple` : `${targetSect.name.zh}内门弟子`;
        if (targetSect.branch_flag) save.world.flags[targetSect.branch_flag] = true;
      }
      npcState.inner_disciple = true;
      npcState.relation = "master_inner";
      if (!Array.isArray(player.inner_masters)) player.inner_masters = [];
      if (!player.inner_masters.includes(relNpc)) player.inner_masters.push(relNpc);
    } else if (relRole === "dismiss") {
      npcState.is_companion = false;
      npcState.relation = aff >= 35 ? "ally" : aff >= 15 ? "friend" : "neutral";
    } else {
      npcState.relation = relRole;
    }
    relationUpdate = {
      npc_id: relNpc,
      role: relRole,
      affinity: aff,
      is_companion: Boolean(npcState.is_companion),
      inner_disciple: Boolean(npcState.inner_disciple),
    };
  }
  if (flags.note || branchId) {
    const noteText = String(flags.note || branchRipple || "").trim();
    if (noteText) {
      if (!save.memories) save.memories = {};
      if (!Array.isArray(save.memories.player)) save.memories.player = [];
      save.memories.player.push({
        time: formatVirtualTime(save.world.time, lang),
        text: noteText.slice(0, 80),
        pinned: Boolean(branchId),
      });
    }
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      applied: {
        silver: silverDelta || undefined,
        hp: hpDelta || undefined,
        neili: neiliDelta || undefined,
        affinity: affNpc ? { [affNpc]: affDelta } : undefined,
        sect_affinity: sectAffId ? { [sectAffId]: sectAffDelta } : undefined,
        flag: flagKey ? { [flagKey]: flagVal } : undefined,
        branch: branchId ? { id: branchId, ripple: branchRipple } : undefined,
        move_npc: moveNpcId ? { npc_id: moveNpcId, room_id: moveRoomId } : undefined,
        sect: updatedSect || undefined,
        title: updatedTitle || undefined,
        reveal_immortal: revealedNpc || undefined,
        relation: relationUpdate || undefined,
      },
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
