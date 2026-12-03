import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadWorldData } from "../src/data.js";
import { createInitialSave } from "../src/storage.js";
import { evaluateMortalLifespan } from "../src/story_db.js";
import { advanceTime, KE_PER_MONTH, KE_PER_YEAR } from "../src/time.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const ENTRY = path.join(REPO_ROOT, "src", "index.js");

function runCli(args, tmpDir) {
  const res = spawnSync(process.execPath, [ENTRY, ...args], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      LLMD_LLMD_DIR: path.join(tmpDir, ".llmd"),
      LLMD_IMAGE_DIR: path.join(tmpDir, "image"),
    },
    encoding: "utf8",
  });
  assert.equal(res.status, 0, `CLI exited with ${res.status}: ${res.stderr}`);
  return JSON.parse(res.stdout);
}

test("Xiaoao Jianghu world: Qingshui exit gate, 4 travel modes (walk/carriage/horse/boat), IF branches, and Final Boss Huang Shang", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-xiaoao-"));
  try {
    // 1. Start in Qingshui Town (using Shushan Immortal for rapid end-to-end story verification)
    const created = runCli(
      ["save", "new", "x1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"],
      tmpDir
    );
    assert.equal(created.ok, true);

    // 2. Exit gate: cannot leave Qingshui Town via travel OR sword flight before defeating bandit_boss
    const blockedTravel = runCli(["go", "travel", "fuzhou", "--by", "carriage"], tmpDir);
    assert.equal(blockedTravel.ok, false);
    assert.equal(blockedTravel.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    const blockedFly = runCli(["go", "fly", "fuzhou"], tmpDir);
    assert.equal(blockedFly.ok, false);
    assert.equal(blockedFly.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    // 3. Defeat Ruined Temple killer (bandit_boss) to unlock Qingshui Town exit
    runCli(["go", "fly", "temple"], tmpDir);
    const bossKill = runCli(
      ["fight", "bandit_boss", "--mode", "kill", "--stance", "aggro", "--action", "yujian"],
      tmpDir
    );
    assert.equal(bossKill.ok, true);
    assert.equal(bossKill.data.outcome, "kill_win");

    // 4. Travel list & 4 travel modes from Qingshui Post Road (road)
    runCli(["go", "east"], tmpDir); // temple -> road (清水镇官道驿站)
    const listRes = runCli(["go", "travel"], tmpDir);
    assert.equal(listRes.ok, true);
    assert.equal(listRes.data.qingshui_unlocked, true);
    assert.ok(listRes.data.routes.some((r) => r.room_id === "fuzhou"));
    assert.ok(listRes.data.routes.some((r) => r.room_id === "hengyang"));
    assert.ok(listRes.data.routes.some((r) => r.room_id === "palace" && r.locked === true));

    // Walk vs Carriage time comparison (walk = 2x carriage time, 0 silver)
    const walkRes = runCli(["go", "travel", "hengyang", "--by", "walk"], tmpDir);
    assert.equal(walkRes.ok, true);
    assert.equal(walkRes.data.silver_spent, 0);
    const walkKe = walkRes.data.ke_elapsed;

    // Boat travel between ports (hengyang -> road)
    const boatRes = runCli(["go", "travel", "road", "--by", "boat"], tmpDir);
    assert.equal(boatRes.ok, true);
    assert.equal(boatRes.data.travel_by, "boat");
    assert.ok(boatRes.data.silver_spent > 0);
    assert.ok(boatRes.data.ke_elapsed < walkKe);

    // Carriage travel (road -> hengyang): exactly half of walk time
    const carriageRes = runCli(["go", "travel", "hengyang", "--by", "carriage"], tmpDir);
    assert.equal(carriageRes.ok, true);
    assert.equal(carriageRes.data.ke_elapsed * 2, walkKe);

    // Boat rejected to landlocked Huashan
    const badBoat = runCli(["go", "travel", "huashan", "--by", "boat"], tmpDir);
    assert.equal(badBoat.ok, false);
    assert.equal(badBoat.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    // Buy swift_horse at road postmaster & travel by horse (fastest mortal travel = 0.5x carriage)
    runCli(["go", "fly", "road"], tmpDir);
    const buyHorse = runCli(["trade", "buy", "swift_horse"], tmpDir);
    assert.equal(buyHorse.ok, true);
    const horseRes = runCli(["go", "travel", "hengyang", "--by", "horse"], tmpDir);
    assert.equal(horseRes.ok, true);
    assert.equal(horseRes.data.silver_spent, 0);
    assert.equal(horseRes.data.ke_elapsed * 2, carriageRes.data.ke_elapsed);

    // 5. Hengyang IF branch: advance 3 months to canon Golden Basin start (Day 90, M6 D1), then save Liu Zhengfeng & Qu Yang by defeating Fei Bin
    runCli(["go", "fly", "home"], tmpDir);
    assert.equal(runCli(["train", "meditate", "--months", "3"], tmpDir).ok, true);
    runCli(["go", "fly", "liu_manor"], tmpDir);
    const acceptBasin = runCli(["talk", "liu_zhengfeng", "quest", "golden_basin"], tmpDir);
    assert.equal(acceptBasin.ok, true);
    assert.ok(acceptBasin.data.quest.if_branches.if_save);
    // Defeat Fei Bin (400 HP)
    let feiKill = runCli(
      ["fight", "fei_bin", "--mode", "kill", "--stance", "aggro", "--action", "yujian"],
      tmpDir
    );
    if (feiKill.ok && feiKill.data.outcome === "ongoing") {
      feiKill = runCli(
        ["fight", "fei_bin", "--mode", "kill", "--stance", "aggro", "--action", "yujian"],
        tmpDir
      );
    }
    assert.equal(feiKill.ok, true);
    assert.equal(feiKill.data.outcome, "kill_win");
    const completeBasin = runCli(["talk", "liu_zhengfeng", "quest", "golden_basin"], tmpDir);
    assert.equal(completeBasin.ok, true);
    assert.equal(completeBasin.data.quest_action, "completed");

    // 6. Huashan Siguo Cliff: apprentice under Feng Qingyang (affinity >= 50) to learn Dugu Nine Swords
    runCli(["go", "fly", "siguo_cliff"], tmpDir);
    runCli(["look", "--search"], tmpDir);
    runCli(["event-effect", "--affinity", "feng_qingyang:55"], tmpDir);
    assert.equal(runCli(["sect", "apprentice", "feng_qingyang"], tmpDir).ok, true);
    const learnDugu = runCli(["talk", "feng_qingyang"], tmpDir);
    assert.equal(learnDugu.ok, true);
    assert.ok(learnDugu.data.learned_skills.includes("dugu_nine_swords"));

    // 7. Imperial Palace is locked until Dongfang Bubai is defeated at Black Wood Cliff
    const palaceLocked = runCli(["go", "fly", "palace"], tmpDir);
    assert.equal(palaceLocked.ok, false);
    assert.equal(palaceLocked.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    runCli(["go", "fly", "heimuya_garden"], tmpDir);
    let dfOut = "ongoing";
    for (let i = 0; i < 10 && dfOut === "ongoing"; i += 1) {
      const r = runCli(
        ["fight", "dongfang_bubai", "--mode", "kill", "--stance", "aggro", "--action", "dao", "--spell", "wulei"],
        tmpDir
      );
      dfOut = r.data.outcome;
    }
    assert.equal(dfOut, "kill_win");

    // 8. Enter Imperial Palace Inner Sanctum & defeat Final Boss Huang Shang (1500 HP)
    const enterPalace = runCli(["go", "fly", "palace"], tmpDir);
    assert.equal(enterPalace.ok, true);
    assert.equal(enterPalace.hud.room_name, "皇城·深宫大内秘殿");

    let hsRes = null;
    for (let i = 0; i < 15; i += 1) {
      hsRes = runCli(
        ["fight", "huang_shang", "--mode", "kill", "--stance", "aggro", "--action", "dao", "--spell", "wulei"],
        tmpDir
      );
      if (hsRes.data.outcome === "kill_win") break;
    }
    assert.equal(hsRes.data.outcome, "kill_win");
    const finaleEv = hsRes.events.find((e) => e.type === "demo_cleared" && e.finale === true);
    assert.ok(finaleEv, "Expected finale event upon defeating Huang Shang");
    assert.equal(finaleEv.npc_id, "huang_shang");

    // 9. Guide xiaoao is accessible
    const g = runCli(["guide", "xiaoao"], tmpDir);
    assert.equal(g.ok, true);
    assert.ok(g.data.content.includes("黄裳"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Xiaoao Jianghu IF ripple audit: bixie_manual pickup, Plum Manor dungeon gate, Ren Yingying IF reward, and Huang Shang weakened by IF branches", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-xiaoao-if-"));
  try {
    runCli(["save", "new", "if1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    // Clear Qingshui gate
    runCli(["go", "fly", "temple"], tmpDir);
    runCli(["fight", "bandit_boss", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);

    // Advance 3 months so Yu Canghai arrives at Fuzhou (Day 60) and Fei Bin arrives at Liu Manor (Day 90)
    runCli(["go", "fly", "home"], tmpDir);
    assert.equal(runCli(["train", "meditate", "--months", "3"], tmpDir).ok, true);

    // 1. bixie_manual is attainable at xiangyang_lane once unlocked
    runCli(["event-effect", "--branch", "xiangyang_lane_unlocked"], tmpDir);
    runCli(["go", "fly", "xiangyang_lane"], tmpDir);
    const takeManual = runCli(["take", "bixie_manual"], tmpDir);
    assert.equal(takeManual.ok, true);

    // 2. Save Fuzhou (fuwei_saved) -> Lin Zhennan gratitude reward
    runCli(["go", "west"], tmpDir); // xiangyang_lane -> fuzhou
    runCli(["fight", "yu_canghai", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["fight", "yu_canghai", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    const linTalk = runCli(["talk", "lin_zhennan"], tmpDir);
    assert.equal(linTalk.ok, true);
    assert.ok(linTalk.data.if_impacts.some((x) => x.includes("fuwei_saved")));

    // 3. Save Liu & Qu (liu_qu_saved) -> Ren Yingying gives free Jade Dew Elixir (+15 affinity)
    runCli(["go", "fly", "liu_manor"], tmpDir);
    runCli(["fight", "fei_bin", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["fight", "fei_bin", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["go", "fly", "luoyang"], tmpDir);
    const yyTalk = runCli(["talk", "ren_yingying"], tmpDir);
    assert.equal(yyTalk.ok, true);
    assert.ok(yyTalk.data.if_impacts.some((x) => x.includes("liu_qu_saved")));
    assert.equal(yyTalk.data.affinity, 15);

    // 4. Plum Manor dungeon gate: meizhuang_dungeon hidden & blocked before defeating Huangzhonggong
    const flyBlocked = runCli(["go", "fly", "meizhuang_dungeon"], tmpDir);
    assert.equal(flyBlocked.ok, false);
    assert.equal(flyBlocked.error.code, "ACTION_FORBIDDEN_IN_ROOM");
    runCli(["go", "fly", "meizhuang"], tmpDir);
    const northBlocked = runCli(["go", "north"], tmpDir);
    assert.equal(northBlocked.ok, false);
    assert.equal(northBlocked.error.code, "NO_EXIT");
    runCli(["fight", "huangzhonggong", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["fight", "huangzhonggong", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["go", "north"], tmpDir); // enter meizhuang_dungeon
    runCli(["event-effect", "--affinity", "ren_woxing:55"], tmpDir);
    assert.equal(runCli(["sect", "apprentice", "ren_woxing"], tmpDir).ok, true);
    const rwxOpen = runCli(["talk", "ren_woxing"], tmpDir);
    assert.equal(rwxOpen.ok, true);
    assert.ok(rwxOpen.data.learned_skills.includes("xixing_force"));

    // 5. Defeat Dongfang Bubai (weakened by meizhuang_cleared) -> Face Huang Shang (weakened by fuwei_saved + liu_qu_saved)
    runCli(["go", "fly", "heimuya_garden"], tmpDir);
    const dfFirst = runCli(["fight", "dongfang_bubai", "--mode", "kill", "--stance", "aggro", "--action", "dao", "--spell", "wulei"], tmpDir);
    assert.ok(dfFirst.data.if_modifiers.some((m) => m.includes("meizhuang_cleared")));
    for (let i = 0; i < 10 && dfFirst.data.outcome === "ongoing"; i += 1) {
      const r = runCli(["fight", "dongfang_bubai", "--mode", "kill", "--stance", "aggro", "--action", "dao", "--spell", "wulei"], tmpDir);
      if (r.data.outcome === "kill_win") break;
    }
    runCli(["go", "fly", "palace"], tmpDir);
    const hsFirst = runCli(["fight", "huang_shang", "--mode", "kill", "--stance", "aggro", "--action", "dao", "--spell", "wulei"], tmpDir);
    assert.equal(hsFirst.ok, true);
    assert.ok(hsFirst.data.if_modifiers.some((m) => m.includes("fuwei_saved") && m.includes("liu_qu_saved")));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("NPC combat power hierarchy matches Xiaoao Jianghu original novel tiers", () => {
  const npcs = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src/data/npcs.json"), "utf8"));
  const byId = Object.fromEntries(npcs.map((n) => [n.id, n]));

  // Era check: Hengyang Returning Geese Pavilion Linghu Chong (pre-Dugu Nine Swords) < Tian Boguang
  assert.ok(byId.linghu_chong.effective_level < byId.tian_boguang.effective_level);

  // Strict canonical power ladder
  const ladder = [
    "thug",
    "lin_pingzhi",
    "lin_zhennan",
    "linghu_chong",
    "ren_yingying",
    "tian_boguang",
    "yu_canghai",
    "liu_zhengfeng",
    "fei_bin",
    "qu_yang",
    "huangzhonggong",
    "yue_buqun",
    "xiang_wentian",
    "zuo_lengchan",
    "ren_woxing",
    "fangzheng",
    "feng_qingyang",
    "dongfang_bubai",
    "huang_shang",
  ];
  for (let i = 0; i < ladder.length - 1; i += 1) {
    const a = byId[ladder[i]];
    const b = byId[ladder[i + 1]];
    assert.ok(
      a.effective_level < b.effective_level,
      `Expected ${a.id}(${a.effective_level}) < ${b.id}(${b.effective_level})`
    );
  }
  // Significant gap for Dongfang Bubai (+7 over Feng Qingyang) and Huang Shang (+8 over Dongfang Bubai)
  assert.ok(byId.dongfang_bubai.effective_level - byId.feng_qingyang.effective_level >= 7);
  assert.ok(byId.huang_shang.effective_level - byId.dongfang_bubai.effective_level >= 8);
});

test("Xiaoao Jianghu 5-tier martial arts catalog: requirements, difficulty scaling, tier power bonus, and bixie_manual study", async () => {
  const { calcEffectiveLevel, calcPracticeCost } = await import("../src/formulas.js");
  const { loadWorldData } = await import("../src/data.js");
  const worldData = loadWorldData();

  // 1. All 28 martial arts carry tier, difficulty, power_bonus, and exp/int/potential requirements
  assert.equal(worldData.skills.length, 82);
  for (const sk of worldData.skills) {
    assert.ok(sk.tier >= 1 && sk.tier <= 5);
    assert.ok(sk.difficulty >= 1.0);
    assert.ok(sk.requirements && "min_exp" in sk.requirements && "min_int" in sk.requirements && "min_potential" in sk.requirements);
  }

  // 2. Higher-tier skills have strictly higher practice difficulty cost and higher effective combat power
  const t1 = worldData.skillsById.qingyun_sword;
  const t4 = worldData.skillsById.dugu_nine_swords;
  const t5 = worldData.skillsById.kuihua_needle;
  assert.ok(calcPracticeCost(20, 20, t1.difficulty) < calcPracticeCost(20, 20, t4.difficulty));
  assert.ok(calcPracticeCost(20, 20, t4.difficulty) < calcPracticeCost(20, 20, t5.difficulty));

  const mockP1 = { skills: { basic_sword: { level: 20 }, qingyun_sword: { level: 20 } }, enabled: { sword: "qingyun_sword" } };
  const mockP4 = { skills: { basic_sword: { level: 20 }, dugu_nine_swords: { level: 20 } }, enabled: { sword: "dugu_nine_swords" } };
  assert.equal(calcEffectiveLevel(mockP4, "sword", worldData) - calcEffectiveLevel(mockP1, "sword", worldData), 12);

  // 3. CLI requirement enforcement: low-exp/low-int player cannot learn Dugu Nine Swords from Feng Qingyang
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-ma-req-"));
  try {
    runCli(["save", "new", "r1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--attrs", "24,15,21,20", "--lang", "zh"], tmpDir);
    runCli(["go", "fly", "temple"], tmpDir);
    runCli(["fight", "bandit_boss", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["go", "fly", "siguo_cliff"], tmpDir);
    runCli(["look", "--search"], tmpDir);
    const rejected = runCli(["talk", "feng_qingyang"], tmpDir);
    assert.equal(rejected.ok, true);
    assert.equal(rejected.data.learned_skills.length, 0);
    assert.ok(rejected.data.locked_skills.some((x) => x.skill_id === "dugu_nine_swords"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Tiered weapons, named Xiaoao swords, non-sword weapons, consumables, and exclusive NPC merchants", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-weapons-"));
  try {
    const created = runCli(["save", "new", "w1", "--name", "剑客", "--lang", "zh"], tmpDir);
    assert.equal(created.ok, true);

    const rawItems = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src/data/items.json"), "utf8"));
    const rawNpcs = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src/data/npcs.json"), "utf8"));
    const itemsList = Array.isArray(rawItems) ? rawItems : rawItems.items;
    const npcsList = Array.isArray(rawNpcs) ? rawNpcs : rawNpcs.npcs;
    const itemsById = Object.fromEntries(itemsList.map((i) => [i.id, i]));
    const npcsById = Object.fromEntries(npcsList.map((n) => [n.id, n]));

    // Verify sword progression strictly increases in ATK and price
    const swordChain = [
      "iron_sword",
      "steel_sword",
      "qingfeng_sword",
      "qinggang_sword",
      "zixia_ancient_sword",
      "longquan_sword",
      "qixian_guqin_sword",
      "zhenwu_sword",
      "xuantie_broken_sword",
    ];
    for (let i = 1; i < swordChain.length; i++) {
      const prev = itemsById[swordChain[i - 1]];
      const curr = itemsById[swordChain[i]];
      assert.ok(curr.atk > prev.atk, `${curr.id} ATK should exceed ${prev.id}`);
      assert.ok(curr.price > prev.price, `${curr.id} price should exceed ${prev.id}`);
      assert.equal(curr.weapon_type, "sword");
    }

    // Verify non-sword weapon types exist and have exclusive owners
    assert.equal(itemsById.wanli_fast_saber.weapon_type, "saber");
    assert.ok(npcsById.tian_boguang.merchant_items.includes("wanli_fast_saber"));
    assert.ok(!npcsById.master_lin.merchant_items.includes("wanli_fast_saber"));

    assert.equal(itemsById.shaolin_zen_staff.weapon_type, "polearm");
    assert.ok(npcsById.fangzheng.merchant_items.includes("shaolin_zen_staff"));

    assert.equal(itemsById.meizhuang_iron_brush.weapon_type, "exotic");
    assert.ok(npcsById.huangzhonggong.merchant_items.includes("meizhuang_iron_brush"));

    assert.equal(itemsById.kuihua_golden_needle.weapon_type, "hidden");
    assert.ok(npcsById.xiang_wentian.merchant_items.includes("kuihua_golden_needle"));

    // Give player silver, move to multi-merchant Fuzhou (lin_zhennan + lin_pingzhi)
    const playerPath = path.join(tmpDir, ".llmd/saves/w1/player.json");
    const worldPath = path.join(tmpDir, ".llmd/saves/w1/world.json");
    const player = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    player.silver = 1000;
    player.room_id = "fuzhou";
    player.stats.hp = 50;
    player.stats.neili = 20;
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    fs.writeFileSync(playerPath, JSON.stringify(player, null, 2));
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    const listRes = runCli(["trade", "list"], tmpDir);
    assert.equal(listRes.ok, true);
    const ids = listRes.data.catalog.map((c) => c.id);
    assert.ok(ids.includes("qingfeng_sword"), "Fuzhou should list Lin Zhennan's qingfeng_sword");
    assert.ok(ids.includes("qingcheng_pine_dagger"), "Fuzhou should list Lin Pingzhi's qingcheng_pine_dagger");

    // Buy Lin Pingzhi's exclusive dagger & equip it
    const buyDagger = runCli(["trade", "buy", "qingcheng_pine_dagger"], tmpDir);
    assert.equal(buyDagger.ok, true);
    assert.equal(buyDagger.data.seller_npc, "lin_pingzhi");

    const eqDagger = runCli(["use", "qingcheng_pine_dagger"], tmpDir);
    assert.equal(eqDagger.ok, true);
    assert.equal(eqDagger.data.equipped_weapon, "qingcheng_pine_dagger");
    assert.equal(eqDagger.data.atk, 16);

    // Trying to buy Feng Qingyang's exclusive sword in Fuzhou must fail
    const badBuy = runCli(["trade", "buy", "xuantie_broken_sword"], tmpDir);
    assert.equal(badBuy.ok, false);

    // Move to Shaolin, buy Fangzheng's baicao_dan & zhenwu_sword, use baicao_dan
    const p2 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p2.room_id = "shaolin";
    fs.writeFileSync(playerPath, JSON.stringify(p2, null, 2));

    const buyDan = runCli(["trade", "buy", "baicao_dan"], tmpDir);
    assert.equal(buyDan.ok, true);
    const useDan = runCli(["use", "baicao_dan"], tmpDir);
    assert.equal(useDan.ok, true);
    assert.ok(useDan.data.hp_gained > 0, "baicao_dan should restore HP");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("GM untethering: narrative story-branch bridging (--branch), dynamic NPC relocation (--move-npc), relaxed caps, and live story_state", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-gm-flex-"));
  try {
    const created = runCli(["save", "new", "g1", "--name", "浪子", "--lang", "zh"], tmpDir);
    assert.equal(created.ok, true);
    assert.ok(created.context.story_state, "context.story_state should be exposed");
    assert.ok(created.context.story_state.pending_branches.includes("fuwei_saved"));
    assert.equal(created.context.story_state.resolved_branches.length, 0);

    // Bridge improvised diplomacy into fuwei_saved with relaxed silver/affinity caps and note
    const bridged = runCli(
      [
        "event-effect",
        "--branch",
        "fuwei_saved",
        "--affinity",
        "lin_zhennan:25",
        "--silver",
        "60",
        "--flag",
        "warning_letter_sent=true",
        "--note",
        "提前密信预警，智退青城派保住福威镖局",
      ],
      tmpDir
    );
    assert.equal(bridged.ok, true);
    assert.equal(bridged.data.applied.branch.id, "fuwei_saved");
    assert.ok(bridged.context.story_state.resolved_branches.includes("fuwei_saved"));
    assert.equal(bridged.context.story_state.sandbox_flags.sb_warning_letter_sent, true);

    // Dynamically relocate Linghu Chong to Huashan to coordinate an improvised encounter
    const moved = runCli(["event-effect", "--move-npc", "linghu_chong:huashan"], tmpDir);
    assert.equal(moved.ok, true);
    assert.equal(moved.data.applied.move_npc.room_id, "huashan");

    // Verify anchored gate/finale bosses cannot be moved and protected victory flags cannot be spoofed
    const badMove = runCli(["event-effect", "--move-npc", "bandit_boss:inn"], tmpDir);
    assert.equal(badMove.ok, false);
    const badBranch = runCli(["event-effect", "--branch", "game_cleared"], tmpDir);
    assert.equal(badBranch.ok, false);
    const badFlag = runCli(["event-effect", "--flag", "boss_defeated=true"], tmpDir);
    assert.equal(badFlag.ok, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Full-world all-region NPC smoke (Five Mountains, Shaolin, Plum Manor, Black Wood Cliff, Palace) & Faction/Usurpation IF lines", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-allregions-"));
  try {
    runCli(["save", "new", "f1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);

    // Unlock Qingshui & Palace for full-map verification
    const worldPath = path.join(tmpDir, ".llmd/saves/f1/world.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    world.flags.meizhuang_cleared = true;
    world.flags.siguo_cave_found = true;
    world.flags.xiangyang_lane_unlocked = true;
    world.flags.palace_unlocked = true;
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    // Verify all major Xiaoao regions & their Day-1 pre-canon NPCs are reachable and interactive
    const regionChecks = [
      ["fuzhou", ["lin_zhennan", "lin_pingzhi"]],
      ["xiangyang_lane", []],
      ["hengyang", ["linghu_chong", "yilin", "tian_boguang"]],
      ["liu_manor", ["liu_zhengfeng"]],
      ["hengyang_valley", ["qu_yang"]],
      ["huashan", ["yue_buqun"]],
      ["siguo_cliff", ["feng_qingyang"]],
      ["luoyang", ["ren_yingying"]],
      ["shaolin", ["fangzheng"]],
      ["shaolin_damo", ["fangsheng"]],
      ["meizhuang", ["huangzhonggong"]],
      ["meizhuang_dungeon", ["ren_woxing"]],
      ["songshan_junji", ["zuo_lengchan"]],
      ["songshan_hall", ["fei_bin"]],
      ["qingcheng", ["yu_canghai"]],
      ["heimuya", ["xiang_wentian"]],
      ["heimuya_garden", ["dongfang_bubai"]],
      ["palace", ["huang_shang"]],
    ];

    for (const [roomId, expectedNpcs] of regionChecks) {
      const flyRes = runCli(["go", "fly", roomId], tmpDir);
      assert.equal(flyRes.ok, true, `Failed to reach ${roomId}`);
      const present = flyRes.context.npcs.map((n) => n.id);
      for (const npcId of expectedNpcs) {
        assert.ok(present.includes(npcId), `Expected ${npcId} in ${roomId}, got ${present}`);
        const talkRes = runCli(["talk", npcId], tmpDir);
        assert.equal(talkRes.ok, true, `Failed talking to ${npcId} in ${roomId}`);
      }
    }

    // Verify Faction Joining & Usurpation IF lines:
    // 1) Join Sun Moon Cult (Demon Cult)
    const rSun = runCli(
      ["event-effect", "--branch", "joined_sunmoon", "--sect", "日月神教", "--title", "日月神教右使"],
      tmpDir
    );
    assert.equal(rSun.ok, true);
    assert.equal(rSun.context.story_state.sect, "日月神教");
    assert.ok(rSun.context.story_state.resolved_branches.includes("joined_sunmoon"));

    // 2) Join Shaolin
    const rShao = runCli(
      ["event-effect", "--branch", "joined_shaolin", "--sect", "少林寺", "--title", "少林俗家高徒"],
      tmpDir
    );
    assert.equal(rShao.ok, true);
    assert.ok(rShao.context.story_state.resolved_branches.includes("joined_shaolin"));

    // 3) Join Songshan -> Oust Zuo Lengchan as Mount Song Master -> Merge Five Mountains Sword Sects
    runCli(["event-effect", "--branch", "joined_songshan", "--sect", "嵩山派"], tmpDir);
    const rUsurp = runCli(
      ["event-effect", "--branch", "songshan_usurped", "--sect", "嵩山派", "--title", "嵩山派掌门"],
      tmpDir
    );
    assert.equal(rUsurp.ok, true);
    assert.ok(rUsurp.context.story_state.resolved_branches.includes("songshan_usurped"));

    const rMerge = runCli(
      ["event-effect", "--branch", "wuyue_merged_player", "--sect", "五岳剑派", "--title", "五岳剑派总盟主"],
      tmpDir
    );
    assert.equal(rMerge.ok, true);
    assert.equal(rMerge.context.story_state.sect, "五岳剑派");
    assert.equal(rMerge.context.story_state.faction_title, "五岳剑派总盟主");
    assert.ok(rMerge.hud.title.includes("五岳剑派总盟主"));
    assert.ok(rMerge.context.story_state.resolved_branches.includes("wuyue_merged_player"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Zero-dependency relational Story Graph DB, 19 NPC original-novel personas, off-screen rumor evolution, and Dongfang->Huang Shang emergence trigger", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-storygraph-"));
  try {
    const created = runCli(["save", "new", "sg1", "--name", "浪客", "--lang", "zh"], tmpDir);
    assert.equal(created.ok, true);
    assert.ok(created.context.story_graph, "context.story_graph should be exposed every turn");
    assert.equal(created.context.story_graph.brewing_nodes.length, 0, "all nodes start dormant during 2-month pre-canon calm");
    assert.equal(created.context.story_graph.world_phase, "pre_canon_calm");
    assert.equal(created.context.story_graph.days_until_canon, 60);

    // 1. Verify all 19 major story NPCs have original-novel persona profiles queryable via story query --npc
    const majorNpcs = [
      "lin_zhennan", "lin_pingzhi", "yu_canghai", "linghu_chong", "yilin", "tian_boguang",
      "liu_zhengfeng", "qu_yang", "fei_bin", "yue_buqun", "feng_qingyang", "ren_yingying",
      "fangzheng", "huangzhonggong", "ren_woxing", "zuo_lengchan", "xiang_wentian",
      "dongfang_bubai", "huang_shang",
    ];
    for (const npcId of majorNpcs) {
      const q = runCli(["story", "query", "--npc", npcId], tmpDir);
      assert.equal(q.ok, true);
      assert.ok(q.data.npc_profile.persona?.obsession, `${npcId} missing persona.obsession`);
      assert.ok(q.data.npc_profile.persona?.bottom_line, `${npcId} missing persona.bottom_line`);
    }

    // 2. Network evolution: player takes over Fuwei Escort in Fuzhou, while DM advances Hengyang independently with a rumor
    const advFuwei = runCli(
      [
        "story", "advance",
        "--node", "fuwei_crisis",
        "--status", "resolved",
        "--outcome", "player_takes_fuwei",
        "--rumor", "玩家救下林震南并接管福威镖局，辟邪剑谱未曾流入江湖。",
        "--summary", "救下林震南并接管福威镖局",
        "--tags", "fuzhou,fuwei",
      ],
      tmpDir
    );
    assert.equal(advFuwei.ok, true);
    assert.ok(advFuwei.data.synced_flags.includes("fuwei_saved"));

    const advHengyang = runCli(
      [
        "story", "advance",
        "--node", "golden_basin",
        "--status", "resolved",
        "--outcome", "canon_tragedy",
        "--rumor", "即便辟邪剑法未现世，左冷禅仍遣费彬血洗了衡阳刘正风全家！",
      ],
      tmpDir
    );
    assert.equal(advHengyang.ok, true);
    assert.ok(
      advHengyang.context.story_graph.recent_rumors.some((r) => r.includes("血洗了衡阳刘正风全家")),
      "Off-screen Hengyang rumor should propagate into context.story_graph"
    );

    // 3. Off-canon IF branch: Dongfang marches out for Yang Lianting -> player defeats Dongfang -> MUST trigger Huang Shang emergence
    const advMarch = runCli(
      [
        "story", "advance",
        "--node", "heimuya_coup",
        "--status", "brewing",
        "--outcome", "dongfang_marches_for_yang",
        "--rumor", "东方不败为护杨莲亭大举出关，黑木崖铁骑南下！",
      ],
      tmpDir
    );
    assert.equal(advMarch.ok, true);
    assert.equal(advMarch.context.story_graph.huang_shang_emerged, false);

    const advDefeat = runCli(
      [
        "story", "advance",
        "--node", "heimuya_coup",
        "--status", "resolved",
        "--outcome", "dongfang_marches_defeated",
        "--summary", "迎战出关的东方不败并将其击败",
      ],
      tmpDir
    );
    assert.equal(advDefeat.ok, true);
    assert.equal(advDefeat.data.finale_trigger?.huang_shang_emerged, true);
    assert.equal(advDefeat.context.story_graph.huang_shang_emerged, true);
    assert.ok(advDefeat.context.story_state.resolved_branches.includes("palace_unlocked"));

    // 4. Verify relational query by tag & node
    const qFinale = runCli(["story", "query", "--node", "palace_finale"], tmpDir);
    assert.equal(qFinale.ok, true);
    assert.equal(qFinale.data.nodes[0].status, "brewing");
    assert.equal(qFinale.data.nodes[0].current_outcome, "huang_shang_emerged");
    const qTag = runCli(["story", "query", "--tag", "huang_shang_emerged"], tmpDir);
    assert.equal(qTag.ok, true);
    assert.ok(qTag.data.choices.length >= 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DM autonomous narrative clues (story clue) and custom zero-stat narrative items/tokens (story item) in bag and room", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-storyitem-"));
  try {
    runCli(["save", "new", "ci1", "--name", "密探", "--lang", "zh"], tmpDir);

    // 1. DM creates a structured clue
    const cRes = runCli(
      [
        "story", "clue",
        "--title", "嵩山密探口供",
        "--detail", "费彬南下衡阳前曾密会青城派弟子，疑有联合发难之谋。",
        "--node", "golden_basin",
        "--tags", "songshan,hengyang",
      ],
      tmpDir
    );
    assert.equal(cRes.ok, true);
    assert.equal(cRes.data.clue.title, "嵩山密探口供");
    assert.equal(cRes.context.story_graph.total_clues, 1);

    // 2. DM mints a custom forged letter directly into player's bag
    const bagItem = runCli(
      [
        "story", "item",
        "--id", "forged_zuo_letter",
        "--name", "伪造的左冷禅密信",
        "--desc", "仿左冷禅笔迹写就的假密信，可用于离间岳不群与嵩山派。",
        "--node", "huashan_schism",
      ],
      tmpDir
    );
    assert.equal(bagItem.ok, true);
    assert.equal(bagItem.data.item.id, "sb_item_forged_zuo_letter");
    assert.equal(bagItem.data.placement, "bag");

    const bag = runCli(["bag"], tmpDir);
    assert.equal(bag.ok, true);
    const foundInBag = bag.data.quest_items.find((i) => i.id === "sb_item_forged_zuo_letter");
    assert.ok(foundInBag, "Custom narrative item should appear in bag");
    assert.equal(foundInBag.name, "伪造的左冷禅密信");
    assert.ok(foundInBag.desc.includes("离间岳不群"));

    // Custom narrative token cannot be abused as a weapon/consumable via use
    const useBad = runCli(["use", "sb_item_forged_zuo_letter"], tmpDir);
    assert.equal(useBad.ok, false);

    // 3. DM places a custom token on the ground of current room (home), player sees it in look & takes it
    const groundItem = runCli(
      [
        "story", "item",
        "--id", "heimuya_pass",
        "--name", "黑木崖暗桩腰牌",
        "--desc", "刻有日月暗纹的铁牌，出示可免黑木崖外围盘查。",
        "--room", "home",
      ],
      tmpDir
    );
    assert.equal(groundItem.ok, true);
    assert.equal(groundItem.data.placement, "room:home");
    assert.ok(groundItem.context.items.some((i) => i.id === "sb_item_heimuya_pass" && i.name === "黑木崖暗桩腰牌"));

    const taken = runCli(["take", "sb_item_heimuya_pass"], tmpDir);
    assert.equal(taken.ok, true);

    // 4. story query returns both clues and custom_items
    const q = runCli(["story", "query"], tmpDir);
    assert.equal(q.ok, true);
    assert.equal(q.data.clues.length, 1);
    assert.equal(q.data.custom_items.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("NPC rumor_scope boundary: townspeople (local_only) do not share Jianghu rumors, while innkeeper/postmaster/Jianghu heroes do", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-rumorscope-"));
  try {
    const rawNpcs = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src/data/npcs.json"), "utf8"));
    const npcsList = Array.isArray(rawNpcs) ? rawNpcs : rawNpcs.npcs;
    const validScopes = new Set(["local_only", "jianghu_rumor", "insider_secret"]);
    for (const npc of npcsList) {
      assert.ok(validScopes.has(npc.rumor_scope), `${npc.id} missing valid rumor_scope`);
    }

    runCli(["save", "new", "rs1", "--name", "侠客", "--lang", "zh"], tmpDir);
    // Home -> west (square) -> south? Wait: check granny_zhang at well (home -> north? Let's test via square -> east/north)
    // Visit inn (xiaoer: jianghu_rumor) and well/square (granny_zhang: local_only)
    const pPath = path.join(tmpDir, ".llmd/saves/rs1/player.json");
    const p = JSON.parse(fs.readFileSync(pPath, "utf8"));
    p.room_id = npcsList.find((n) => n.id === "granny_zhang").room_id;
    fs.writeFileSync(pPath, JSON.stringify(p, null, 2));

    const talkGranny = runCli(["talk", "granny_zhang"], tmpDir);
    assert.equal(talkGranny.ok, true);
    assert.equal(talkGranny.data.rumor_scope, "local_only");
    assert.ok(talkGranny.data.rumor_note.includes("市井小民"));
    assert.equal(talkGranny.data.known_rumors, undefined);

    const p2 = JSON.parse(fs.readFileSync(pPath, "utf8"));
    p2.room_id = "inn";
    fs.writeFileSync(pPath, JSON.stringify(p2, null, 2));

    const talkXiaoer = runCli(["talk", "xiaoer"], tmpDir);
    assert.equal(talkXiaoer.ok, true);
    assert.equal(talkXiaoer.data.rumor_scope, "jianghu_rumor");
    assert.equal(talkXiaoer.data.rumor_note, undefined);
    assert.ok(Array.isArray(talkXiaoer.data.known_rumors) && talkXiaoer.data.known_rumors.length > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DM dynamic NPC quest dispatch and resolution (story quest) respecting reward caps and character alignment", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-dynquest-"));
  try {
    runCli(["save", "new", "dq1", "--name", "义士", "--lang", "zh"], tmpDir);

    // 1. Over-cap silver reward is rejected
    const badCap = runCli(
      [
        "story", "quest",
        "--giver", "lin_zhennan",
        "--title", "天价悬赏",
        "--desc", "测试超限奖励",
        "--silver", "500",
      ],
      tmpDir
    );
    assert.equal(badCap.ok, false);

    // 2. Lin Zhennan dynamically issues a character-consistent quest within caps
    const created = runCli(
      [
        "story", "quest",
        "--giver", "lin_zhennan",
        "--title", "暗查青城落脚处",
        "--desc", "林震南忧心青城派动向，私托你打探余沧海弟子在福州城外的落脚点。",
        "--node", "fuwei_crisis",
        "--silver", "35",
        "--affinity", "12",
      ],
      tmpDir
    );
    assert.equal(created.ok, true);
    assert.equal(created.data.quest.id, "dq_1");
    assert.equal(created.data.quest.status, "active");
    assert.ok(
      created.context.story_graph.active_dynamic_quests.some((q) => q.id === "dq_1" && q.giver === "lin_zhennan")
    );

    const beforeSilver = created.hud.silver;

    // 3. Complete dynamic quest -> grants silver & affinity, updates status & choices log
    const completed = runCli(
      ["story", "quest", "--complete", "dq_1", "--note", "查明青城弟子藏身城南破栈，回报林震南"],
      tmpDir
    );
    assert.equal(completed.ok, true);
    assert.equal(completed.data.quest.status, "completed");
    assert.equal(completed.hud.silver, beforeSilver + 35);
    assert.equal(completed.context.story_graph.active_dynamic_quests.length, 0);

    const q = runCli(["story", "query", "--node", "fuwei_crisis"], tmpDir);
    assert.equal(q.ok, true);
    assert.equal(q.data.dynamic_quests.length, 1);
    assert.equal(q.data.dynamic_quests[0].status, "completed");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("NPC-tier quest authority smoke: Granny Zhang limited to trivial local errands, while Liu Zhengfeng can issue family-protection quests rewarding Hengshan swordplay", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-questtier-"));
  try {
    runCli(["save", "new", "qt1", "--name", "少侠", "--lang", "zh"], tmpDir);

    // A. Granny Zhang (local_only): MUST reject high silver, skill rewards, and major story nodes
    assert.equal(
      runCli(["story", "quest", "--giver", "granny_zhang", "--title", "刺杀左冷禅", "--desc", "超纲任务", "--silver", "50"], tmpDir).ok,
      false,
      "Granny Zhang must NOT offer 50 silver"
    );
    assert.equal(
      runCli(["story", "quest", "--giver", "granny_zhang", "--title", "传授绝学", "--desc", "超纲武学", "--skill", "dugu_nine_swords"], tmpDir).ok,
      false,
      "Granny Zhang must NOT offer martial arts rewards"
    );
    assert.equal(
      runCli(["story", "quest", "--giver", "granny_zhang", "--title", "卷入金盆洗手", "--desc", "超纲大事件", "--node", "golden_basin"], tmpDir).ok,
      false,
      "Granny Zhang must NOT attach major Jianghu story nodes"
    );

    // Granny Zhang CAN issue trivial local errand (find lost cat, 5 silver, 5 affinity)
    const grannyOk = runCli(
      ["story", "quest", "--giver", "granny_zhang", "--title", "寻走失花猫", "--desc", "帮张阿婆在清水镇巷口找回走失的橘猫。", "--silver", "5", "--affinity", "5"],
      tmpDir
    );
    assert.equal(grannyOk.ok, true);
    assert.equal(grannyOk.data.quest.quest_tier, "local_only");

    // B. Liu Zhengfeng (jianghu_rumor): CAN issue family-protection quest tied to golden_basin rewarding his own Hengshan Wushen Swordplay
    const liuOk = runCli(
      [
        "story", "quest",
        "--giver", "liu_zhengfeng",
        "--title", "护送刘府妻小脱险",
        "--desc", "金盆洗手在即，嵩山派暗藏杀机，刘正风密托你护送妻小避难并允诺相授衡山五神剑。",
        "--node", "golden_basin",
        "--silver", "40",
        "--affinity", "18",
        "--skill", "hengshan_wushen_sword",
      ],
      tmpDir
    );
    assert.equal(liuOk.ok, true);
    assert.equal(liuOk.data.quest.quest_tier, "jianghu_rumor");
    assert.equal(liuOk.data.quest.reward_skill, "hengshan_wushen_sword");

    // Liu Zhengfeng CANNOT reward someone else's skill (e.g. Dugu Nine Swords) or >50 silver
    assert.equal(
      runCli(["story", "quest", "--giver", "liu_zhengfeng", "--title", "跨派传功", "--desc", "不可传他人绝学", "--skill", "dugu_nine_swords"], tmpDir).ok,
      false
    );
    assert.equal(
      runCli(["story", "quest", "--giver", "liu_zhengfeng", "--title", "超额重金", "--desc", "超出本档银两", "--silver", "90"], tmpDir).ok,
      false
    );

    // Complete Liu Zhengfeng's quest -> player learns hengshan_wushen_sword & receives 40 silver
    const done = runCli(["story", "quest", "--complete", liuOk.data.quest.id, "--note", "护送刘府妻小安全撤离衡阳，获授衡山五神剑"], tmpDir);
    assert.equal(done.ok, true);
    const st = runCli(["status"], tmpDir);
    assert.ok(st.data.skills.hengshan_wushen_sword, "Completing Liu Zhengfeng's quest should grant hengshan_wushen_sword");

    // C. Feng Qingyang (insider_secret): CAN offer up to 100 silver & Dugu Nine Swords
    const fengOk = runCli(
      ["story", "quest", "--giver", "feng_qingyang", "--title", "思过崖悟剑", "--desc", "破尽五岳石壁招式，领悟无招之境。", "--node", "huashan_schism", "--silver", "80", "--skill", "dugu_nine_swords"],
      tmpDir
    );
    assert.equal(fengOk.ok, true);
    assert.equal(fengOk.data.quest.quest_tier, "insider_secret");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("High-tier NPC affinity & relationship progression: DM +/- affinity, friend/ally/companion following, and inner_disciple discounted skill teaching", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-affinity-"));
  try {
    runCli(["save", "new", "af1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);

    const worldPath = path.join(tmpDir, ".llmd/saves/af1/world.json");
    const playerPath = path.join(tmpDir, ".llmd/saves/af1/player.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    // 1. Recruiting Linghu Chong as companion at 0 affinity MUST fail
    assert.equal(runCli(["event-effect", "--relation", "linghu_chong:companion"], tmpDir).ok, false);

    // 2. DM evaluates actions: negative affinity for Yue Buqun, +60 for Linghu Chong
    assert.equal(runCli(["event-effect", "--affinity", "yue_buqun:-15"], tmpDir).ok, true);
    assert.equal(runCli(["event-effect", "--affinity", "linghu_chong:60"], tmpDir).ok, true);

    // Recruit Linghu Chong as companion -> follows player on go fly
    const compRes = runCli(["event-effect", "--relation", "linghu_chong:companion"], tmpDir);
    assert.equal(compRes.ok, true);
    assert.equal(compRes.data.applied.relation.is_companion, true);
    assert.ok(compRes.context.story_state.companions.includes("linghu_chong"));

    const flyLuoyang = runCli(["go", "fly", "luoyang"], tmpDir);
    assert.equal(flyLuoyang.ok, true);
    assert.ok(
      flyLuoyang.context.npcs.some((n) => n.id === "linghu_chong" && n.is_companion === true),
      "Recruited companion linghu_chong should follow player to luoyang"
    );

    // Dismiss companion
    const dismissRes = runCli(["event-effect", "--relation", "linghu_chong:dismiss"], tmpDir);
    assert.equal(dismissRes.ok, true);
    assert.equal(dismissRes.context.story_state.companions.length, 0);

    // 3. Inner Disciple test with Feng Qingyang (dugu_nine_swords normally requires exp 300, int 20, potential 100)
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.exp = 160;
    p.potential = 60;
    p.attrs.int = 18;
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));

    runCli(["go", "fly", "siguo_cliff"], tmpDir);
    runCli(["look", "--search"], tmpDir);
    const talkBefore = runCli(["talk", "feng_qingyang"], tmpDir);
    assert.equal(talkBefore.ok, true);
    assert.ok(!talkBefore.data.learned_skills.includes("dugu_nine_swords"));

    runCli(["event-effect", "--affinity", "feng_qingyang:55"], tmpDir);
    const innerRes = runCli(["event-effect", "--relation", "feng_qingyang:inner_disciple"], tmpDir);
    assert.equal(innerRes.ok, true);
    assert.ok(innerRes.context.story_state.inner_masters.includes("feng_qingyang"));

    const talkAfter = runCli(["talk", "feng_qingyang"], tmpDir);
    assert.equal(talkAfter.ok, true);
    assert.equal(talkAfter.data.inner_disciple, true);
    assert.ok(talkAfter.data.learned_skills.includes("dugu_nine_swords"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Town Martial Halls expansion: Fuzhou, Hengyang, and Luoyang dojos teach Tier-1 basics & allow sparring, while non-town areas have no dojo", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-dojos-"));
  try {
    runCli(["save", "new", "dj1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    const worldPath = path.join(tmpDir, ".llmd/saves/dj1/world.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    // Check 3 new town martial halls
    const checks = [
      { town: "fuzhou", dir: "south", dojo: "fuzhou_dojo", master: "master_chen", expectedSkills: ["nanquan_force", "fuzhou_saber", "bagua_steps"] },
      { town: "hengyang", dir: "east", dojo: "hengyang_dojo", master: "master_zhou", expectedSkills: ["yangsheng_force", "liuyun_sword", "yanzifei_dodge"] },
      { town: "luoyang", dir: "south", dojo: "luoyang_dojo", master: "master_wang", expectedSkills: ["heluo_force", "jindao_saber", "tashui_dodge"] },
    ];
    for (const c of checks) {
      assert.equal(runCli(["go", "fly", c.town], tmpDir).ok, true);
      const enter = runCli(["go", c.dir], tmpDir);
      assert.equal(enter.ok, true);
      assert.equal(enter.context.room_id, c.dojo);
      const talkRes = runCli(["talk", c.master], tmpDir);
      assert.equal(talkRes.ok, true);
      for (const sid of c.expectedSkills) {
        assert.ok(talkRes.data.learned_skills.includes(sid), `Expected ${c.master} to teach ${sid}`);
      }
      // Sparring works just like Zhenyuan Martial Hall
      const sparRes = runCli(["fight", c.master, "--mode", "spar", "--stance", "aggro"], tmpDir);
      assert.equal(sparRes.ok, true);
      if (sparRes.data.outcome === "ongoing") {
        runCli(["fight", c.master, "--action", "flee"], tmpDir);
      }
    }

    // Verify no dojo was added to villages/wilderness/sect strongholds/private manors
    const rawRooms = fs.readdirSync(path.join(REPO_ROOT, "src/data/rooms")).filter((f) => f.endsWith(".json")).flatMap((f) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src/data/rooms", f), "utf8")));
    const dojoRooms = rawRooms.filter((r) => r.id.includes("dojo")).map((r) => r.id).sort();
    assert.deepEqual(dojoRooms, ["dojo", "fuzhou_dojo", "hengyang_dojo", "luoyang_dojo"]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Sect system: Outer steward 4-criteria join, chores/contribution, coaching, low-tier skill, leave-sect, and Inner Disciple permanent lock", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-sect-"));
  try {
    runCli(["save", "new", "sc1", "--name", "林少侠", "--attrs", "20,20,20,20", "--lang", "zh"], tmpDir);
    const worldPath = path.join(tmpDir, ".llmd/saves/sc1/world.json");
    const playerPath = path.join(tmpDir, ".llmd/saves/sc1/player.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    // Move player to Huashan
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.room_id = "huashan";
    p.exp = 10; // below min_exp 40
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));

    // 1. Join MUST fail when sect_affinity or exp is unmet
    const joinFail = runCli(["sect", "join"], tmpDir);
    assert.equal(joinFail.ok, false);
    assert.ok(joinFail.error.reason.includes("sect_affinity"));
    assert.ok(joinFail.error.reason.includes("exp"));

    // 2. Meet all 4 criteria (sect_affinity >= 10, exp >= 40, int >= 15, potential >= 20)
    const p2 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p2.exp = 50;
    p2.potential = 30;
    fs.writeFileSync(playerPath, JSON.stringify(p2, null, 2));
    assert.equal(runCli(["event-effect", "--sect-affinity", "huashan:15"], tmpDir).ok, true);

    const joinOk = runCli(["sect", "join"], tmpDir);
    assert.equal(joinOk.ok, true);
    assert.equal(joinOk.data.rank, "outer");
    assert.equal(joinOk.data.locked, false);

    // 3. Cannot learn low-tier skill yet (0 contribution < 30)
    assert.equal(runCli(["sect", "learn", "huashan_sword"], tmpDir).ok, false);

    // 4. Perform chores (kitchen_help, armory_sort, herb_garden) -> accumulates 34 contribution
    assert.equal(runCli(["sect", "chore", "kitchen_help"], tmpDir).ok, true);
    assert.equal(runCli(["sect", "chore", "armory_sort"], tmpDir).ok, true);
    const ch3 = runCli(["sect", "chore", "herb_garden"], tmpDir);
    assert.equal(ch3.ok, true);
    assert.equal(ch3.data.total_contribution, 34);

    // 5. Outer steward coaching boosts exp & potential
    const coachRes = runCli(["sect", "coach"], tmpDir);
    assert.equal(coachRes.ok, true);
    assert.ok(coachRes.data.exp_gained > 0 && coachRes.data.potential_gained > 0);

    // 6. Learn low-tier sect skill with contribution
    const learnLow = runCli(["sect", "learn", "huashan_sword"], tmpDir);
    assert.equal(learnLow.ok, true);
    assert.equal(learnLow.data.skill_id, "huashan_sword");
    assert.equal(learnLow.data.remaining_contribution, 4);

    // 7. Outer disciple CAN leave sect by spending sect affinity
    const leaveOk = runCli(["sect", "leave"], tmpDir);
    assert.equal(leaveOk.ok, true);
    assert.equal(leaveOk.data.left_sect, "huashan");
    assert.equal(leaveOk.data.affinity_cost, 15);

    // 8. Direct inner entry via high-tier NPC (Yue Buqun, affinity >= 50)
    assert.equal(runCli(["sect", "apprentice", "yue_buqun"], tmpDir).ok, false); // affinity 0 < 50
    assert.equal(runCli(["event-effect", "--affinity", "yue_buqun:55"], tmpDir).ok, true);
    const appRes = runCli(["sect", "apprentice", "yue_buqun"], tmpDir);
    assert.equal(appRes.ok, true);
    assert.equal(appRes.data.pathway, "direct_inner_entry");
    assert.equal(appRes.data.rank, "inner");
    assert.equal(appRes.data.locked, true);

    // 9. Inner disciple is PERMANENTLY LOCKED: cannot leave sect or switch to another sect
    const leaveBlocked = runCli(["sect", "leave"], tmpDir);
    assert.equal(leaveBlocked.ok, false);
    assert.equal(leaveBlocked.error.code, "RESERVED_FLAG_FORBIDDEN");

    // Move to Shaolin and try to apprentice Fangzheng -> MUST fail because locked in Huashan
    const p3 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p3.room_id = "shaolin";
    fs.writeFileSync(playerPath, JSON.stringify(p3, null, 2));
    assert.equal(runCli(["event-effect", "--affinity", "fangzheng:55"], tmpDir).ok, true);
    assert.equal(runCli(["sect", "apprentice", "fangzheng"], tmpDir).ok, false);
    assert.equal(runCli(["sect", "join"], tmpDir).ok, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("High-tier NPC one-shot random secret art consultation (affinity >= 75, strictly one-time only)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-secret-"));
  try {
    runCli(["save", "new", "sk1", "--name", "独行客", "--attrs", "20,20,20,20", "--lang", "zh"], tmpDir);
    const playerPath = path.join(tmpDir, ".llmd/saves/sk1/player.json");
    const worldPath = path.join(tmpDir, ".llmd/saves/sk1/world.json");
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.room_id = "siguo_cliff";
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));

    // At affinity 60 (< 75), consult-secret MUST fail
    const w = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    w.flags.siguo_cave_found = true;
    w.npcs.feng_qingyang.affinity = 60;
    fs.writeFileSync(worldPath, JSON.stringify(w, null, 2));
    assert.equal(runCli(["sect", "consult-secret", "feng_qingyang"], tmpDir).ok, false);

    // At affinity 75, consult-secret succeeds and grants a random skill from Feng Qingyang's secret_skills
    const w2 = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    w2.npcs.feng_qingyang.affinity = 75;
    fs.writeFileSync(worldPath, JSON.stringify(w2, null, 2));
    const sec1 = runCli(["sect", "consult-secret", "feng_qingyang"], tmpDir);
    assert.equal(sec1.ok, true);
    assert.ok(["dugu_nine_swords", "taishan_shiba_sword", "taxue_dodge"].includes(sec1.data.granted_skill_id));
    assert.equal(sec1.data.secret_granted_permanently_used, true);

    // Second attempt MUST fail forever
    const sec2 = runCli(["sect", "consult-secret", "feng_qingyang"], tmpDir);
    assert.equal(sec2.ok, false);
    assert.equal(sec2.error.code, "QUEST_LIMIT_REACHED");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Catalog integrity: zero ghost skill IDs, 11-sect outer 3-slot Tier-2 non-secret arts, and all 82 skills obtainable", async () => {
  const { loadWorldData } = await import("../src/data.js");
  const { SECTS } = await import("../src/sects.js");
  const worldData = loadWorldData();

  assert.equal(Object.keys(SECTS).length, 11);
  assert.equal(worldData.skills.length, 82);

  const obtainable = new Set([
    "basic_force",
    "basic_sword",
    "basic_dodge",
    "bixie_sword",
    "kuihua_force",
    "kuihua_needle",
    "kuihua_dodge",
    "jiuyin_kuihua",
  ]);

  for (const npc of worldData.npcs) {
    for (const sid of npc.teaches_skills || []) {
      assert.ok(worldData.skillsById[sid], `NPC ${npc.id} teaches unknown skill '${sid}'`);
      obtainable.add(sid);
    }
    for (const sid of npc.secret_skills || []) {
      assert.ok(worldData.skillsById[sid], `NPC ${npc.id} secret_skills has unknown skill '${sid}'`);
      obtainable.add(sid);
    }
  }

  for (const sect of Object.values(SECTS)) {
    assert.ok(worldData.npcsById[sect.steward_npc], `Sect ${sect.id} missing steward ${sect.steward_npc}`);
    assert.ok(worldData.roomsById[sect.room_id], `Sect ${sect.id} missing room ${sect.room_id}`);
    const outerSlots = new Set();
    for (const ls of sect.low_skills) {
      const sk = worldData.skillsById[ls.skill_id];
      assert.ok(sk, `Sect ${sect.id} unknown low_skill '${ls.skill_id}'`);
      assert.ok(sk.tier <= 2, `Sect ${sect.id} outer skill '${ls.skill_id}' must be non-secret Tier <= 2, got Tier ${sk.tier}`);
      outerSlots.add(sk.slot);
      obtainable.add(ls.skill_id);
    }
    assert.deepEqual(
      Array.from(outerSlots).sort(),
      ["dodge", "force", "sword"],
      `Sect ${sect.id} outer steward must provide sword + force + dodge non-secret skills`
    );
    for (const hid of sect.high_npcs) {
      assert.ok(worldData.npcsById[hid], `Sect ${sect.id} missing high_npc '${hid}'`);
    }
  }

  for (const sk of worldData.skills) {
    assert.ok(obtainable.has(sk.id), `Skill '${sk.id}' has no obtainable source in the game`);
  }
});

test("Regression audit: dojo & steward daily spar rewards, >30 skill cap, special force meditate bonus, status & look custom item", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-regress-"));
  try {
    runCli(["save", "new", "rg1", "--name", "检验侠", "--attrs", "20,24,18,18", "--lang", "zh"], tmpDir);
    const playerPath = path.join(tmpDir, ".llmd/saves/rg1/player.json");
    const worldPath = path.join(tmpDir, ".llmd/saves/rg1/world.json");

    // 1. Town martial hall instructor (master_chen) and sect steward (steward_wudang) both grant daily spar rewards
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.room_id = "fuzhou_dojo";
    p.stats.hp = 5;
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));
    let chenEnd = null;
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "master_chen", "--mode", "spar", "--stance", "aggro"], tmpDir);
      chenEnd = f.events.find((e) => e.type === "combat_spar_end");
      if (chenEnd) break;
    }
    assert.ok(chenEnd && chenEnd.rewards && chenEnd.rewards.exp === 25, "master_chen spar should award exp=25");

    const pSteward = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pSteward.room_id = "wudang";
    pSteward.stats.hp = 5;
    fs.writeFileSync(playerPath, JSON.stringify(pSteward, null, 2));
    let wudangEnd = null;
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "steward_wudang", "--mode", "spar", "--stance", "aggro"], tmpDir);
      wudangEnd = f.events.find((e) => e.type === "combat_spar_end");
      if (wudangEnd) break;
    }
    assert.ok(wudangEnd && wudangEnd.rewards && wudangEnd.rewards.exp === 28, "steward_wudang spar should award exp=28");

    // 2. Basic & special skills can practice past level 30 up to calcMaxSkillLevel(exp) <= 60
    const pTrain = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pTrain.room_id = "home";
    pTrain.exp = 3000;
    pTrain.potential = 500;
    pTrain.stats.hp = 300;
    pTrain.stats.hp_max = 300;
    pTrain.stats.food = 100;
    pTrain.stats.jingli = 100;
    pTrain.skills.basic_force = { level: 30, progress: 0 };
    pTrain.skills.basic_sword = { level: 30, progress: 0 };
    pTrain.skills.zixia_force = { level: 35, progress: 0 };
    pTrain.skills.tuna_force = { level: 35, progress: 0 };
    fs.writeFileSync(playerPath, JSON.stringify(pTrain, null, 2));

    const pracRes = runCli(["train", "practice", "--skill", "basic_sword", "--shichen", "3"], tmpDir);
    assert.equal(pracRes.ok, true);
    assert.ok(pracRes.data.level > 30, `basic_sword should advance past 30, got ${pracRes.data.level}`);

    // 3. Meditating with Tier-3 zixia_force gains more neili_max than Tier-1 tuna_force
    runCli(["enable", "force", "tuna_force"], tmpDir);
    const pMed1 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pMed1.stats.neili = 0;
    pMed1.stats.neili_max = 30;
    pMed1.stats.food = 100;
    pMed1.stats.jingli = 100;
    fs.writeFileSync(playerPath, JSON.stringify(pMed1, null, 2));
    const medTuna = runCli(["train", "meditate", "--shichen", "1"], tmpDir);
    assert.equal(medTuna.ok, true);

    runCli(["enable", "force", "zixia_force"], tmpDir);
    const pMed2 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pMed2.stats.neili = 0;
    pMed2.stats.neili_max = 30;
    pMed2.stats.food = 100;
    pMed2.stats.jingli = 100;
    fs.writeFileSync(playerPath, JSON.stringify(pMed2, null, 2));
    const medZixia = runCli(["train", "meditate", "--shichen", "1"], tmpDir);
    assert.equal(medZixia.ok, true);
    assert.ok(medZixia.data.neili_max_gain > medTuna.data.neili_max_gain, "Tier-3 zixia_force should gain more neili_max than Tier-1 tuna_force");

    // 4. status reflects tier power_bonus and difficulty-adjusted next_level_cost
    const st = runCli(["status"], tmpDir);
    assert.equal(st.ok, true);
    assert.equal(st.data.skills.zixia_force.power_bonus, 7);
    assert.equal(st.data.skills.zixia_force.difficulty, 1.7);
    assert.ok(st.data.effective_levels.force >= 57);

    // 5. look resolves custom story item name and description on the room floor
    const cr = runCli(["story", "item", "--id", "jade_token", "--name", "武当玉佩", "--desc", "冲虚道长亲手所赠信物。", "--room", "home"], tmpDir);
    assert.equal(cr.ok, true);
    const lookRoom = runCli(["look"], tmpDir);
    assert.ok(lookRoom.data.items.some((i) => i.name === "武当玉佩"));
    const lookItem = runCli(["look", "sb_item_jade_token"], tmpDir);
    assert.equal(lookItem.ok, true);
    assert.equal(lookItem.data.name, "武当玉佩");
    assert.ok(lookItem.data.desc.includes("冲虚道长"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Jin Yong lore sects expansion: Wudang, Beggar Sect (Junshan boat), Five-Venom, N. Hengshan, Taishan, Qingcheng & Shaolin Fangsheng", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-11sects-"));
  try {
    runCli(["save", "new", "j1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    const worldPath = path.join(tmpDir, ".llmd/saves/j1/world.json");
    const playerPath = path.join(tmpDir, ".llmd/saves/j1/player.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    // 1. Travel by boat from road to Dongting Junshan Beggar Sect HQ
    runCli(["go", "fly", "road"], tmpDir);
    const boatToJunshan = runCli(["go", "travel", "junshan", "--by", "boat"], tmpDir);
    assert.equal(boatToJunshan.ok, true);
    assert.equal(boatToJunshan.context.room_id, "junshan");

    // 2. Verify sect info exposes org_structure and 3-slot low_skills for sects
    for (const sid of ["wudang", "gaibang", "wudu", "beiyue_hengshan", "taishan", "qingcheng", "shaolin", "hengshan", "songshan"]) {
      const info = runCli(["sect", "info", sid], tmpDir);
      assert.equal(info.ok, true);
      assert.ok(info.data.sect_detail.org_structure.length > 10, `Missing org_structure for ${sid}`);
      assert.equal(info.data.sect_detail.low_skills.length, 3, `Expected 3 outer skills for ${sid}`);
    }

    // 3. Verify all 6 new sects + calibrated outer skills (hengshan/songshan/shaolin) support full outer join -> chore -> coach -> learn -> leave loop
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.exp = 100;
    p.potential = 60;
    p.silver = 1000;
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));

    const sectChecks = [
      { id: "wudang", room: "wudang", chore: "zixiao_chant", skill: "wudang_rouyun_sword", extraChore: "alchemy_furnace", extraSkill: "wudang_zongyun_dodge" },
      { id: "gaibang", room: "junshan", chore: "soup_alms", skill: "lianhua_zhang", extraChore: "faction_patrol", extraSkill: "xiaoyaoyou_dodge" },
      { id: "wudu", room: "wuduling", chore: "feed_gu", skill: "wudu_whip", extraChore: "venom_herbs", extraSkill: "wudu_baicao_force" },
      { id: "beiyue_hengshan", room: "beiyue_hengshan", chore: "copy_sutras", skill: "hengshan_wanfa_sword" },
      { id: "taishan", room: "taishan", chore: "bends_patrol", skill: "taishan_sword" },
      { id: "qingcheng", room: "qingcheng", chore: "sword_drill", skill: "songfeng_sword" },
      { id: "hengshan", room: "liu_manor", chore: "sheet_music", skill: "huifeng_luoyan_sword" },
      { id: "songshan", room: "songshan", chore: "drill_yard", skill: "ziwu_shier_sword" },
      { id: "shaolin", room: "shaolin", chore: "luohan_drill", skill: "shaolin_luohan_quan" },
    ];
    for (const sc of sectChecks) {
      runCli(["go", "fly", sc.room], tmpDir);
      assert.equal(runCli(["event-effect", "--sect-affinity", `${sc.id}:20`], tmpDir).ok, true);
      assert.equal(runCli(["sect", "join"], tmpDir).ok, true);
      for (let k = 0; k < 3; k += 1) {
        assert.equal(runCli(["sect", "chore", sc.chore], tmpDir).ok, true);
      }
      if (sc.extraChore) {
        assert.equal(runCli(["sect", "chore", sc.extraChore], tmpDir).ok, true);
        assert.equal(runCli(["sect", "chore", sc.extraChore], tmpDir).ok, true);
      }
      assert.equal(runCli(["sect", "coach"], tmpDir).ok, true);
      assert.equal(runCli(["sect", "learn", sc.skill], tmpDir).ok, true);
      if (sc.extraSkill) {
        assert.equal(runCli(["sect", "learn", sc.extraSkill], tmpDir).ok, true);
      }
      assert.equal(runCli(["sect", "leave"], tmpDir).ok, true);
      // Roll over 1 full day (12 shichen = 96 ke) so daily chore/coach quotas reset cleanly
      if (sc.room === "liu_manor") runCli(["go", "fly", "hengyang"], tmpDir);
      assert.equal(runCli(["train", "meditate", "--shichen", "6"], tmpDir).ok, true);
      assert.equal(runCli(["train", "meditate", "--shichen", "6"], tmpDir).ok, true);
    }

    // 4. Verify new high-tier NPCs (chongxu, xie_feng, lan_fenghuang, dingxian, tianmen, fangsheng) personas, trade, inner apprenticeship & consult-secret
    for (const nid of ["chongxu", "xie_feng", "lan_fenghuang", "dingxian", "tianmen", "fangsheng"]) {
      const q = runCli(["story", "query", "--npc", nid], tmpDir);
      assert.equal(q.ok, true);
      assert.ok(q.data.npc_profile.persona?.obsession, `${nid} missing persona`);
    }

    runCli(["go", "fly", "wuduling"], tmpDir);
    assert.equal(runCli(["trade", "buy", "wubao_wine"], tmpDir).ok, true);
    assert.equal(runCli(["trade", "buy", "scorpion_whip"], tmpDir).ok, true);
    assert.equal(runCli(["event-effect", "--affinity", "lan_fenghuang:55"], tmpDir).ok, true);
    const appWudu = runCli(["sect", "apprentice", "lan_fenghuang"], tmpDir);
    assert.equal(appWudu.ok, true);
    assert.equal(appWudu.data.locked, true);

    runCli(["train", "meditate", "--shichen", "6"], tmpDir);
    runCli(["train", "meditate", "--shichen", "6"], tmpDir);
    assert.equal(runCli(["event-effect", "--affinity", "lan_fenghuang:25"], tmpDir).ok, true);
    const secWudu = runCli(["sect", "consult-secret", "lan_fenghuang"], tmpDir);
    assert.equal(secWudu.ok, true);
    assert.ok(["hansha_sheying", "wuxian_force"].includes(secWudu.data.granted_skill_id));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("50-year seclusion & autonomous world endings: all 4 non-player endings halt cleanly without post-ending simulation", () => {
  const cases = [
    { trajectory: "sunmoon_unified", expectedYears: 10 },
    { trajectory: "wuyue_unified", expectedYears: 10 },
    { trajectory: "kuihua_apocalypse", expectedYears: 10, expectHuangEmerged: true },
    { trajectory: "jianghu_fractured_30y", expectedYears: 30 },
  ];

  for (const c of cases) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `llmd-end-${c.trajectory}-`));
    try {
      runCli(["save", "new", "e1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
      const setTraj = runCli(["story", "ending", "--trajectory", c.trajectory], tmpDir);
      assert.equal(setTraj.ok, true);
      assert.equal(setTraj.data.world_trajectory, c.trajectory);

      // Protagonist stays at Humble Cottage and meditates 50 years straight without intervening
      const med = runCli(["train", "meditate", "--years", "50"], tmpDir);
      assert.equal(med.ok, true);
      assert.equal(med.data.mode, "seclusion");
      assert.equal(med.data.game_ended, true);
      assert.equal(med.data.actual_years_elapsed, c.expectedYears, `${c.trajectory} must halt at Year ${c.expectedYears}`);
      assert.equal(med.data.world_ending.id, c.trajectory);
      assert.ok(med.data.world_ending.chronicle.length >= 6);
      assert.ok(med.data.world_ending.epilogue_instruction.includes("后日谈"));
      assert.ok(med.gm_hint.includes("后日谈"));
      assert.ok(med.events.some((e) => e.type === "demo_cleared" && e.world_ending === true && e.ending_id === c.trajectory));

      if (c.expectHuangEmerged) {
        const q = runCli(["story", "query"], tmpDir);
        assert.equal(q.context.story_graph.huang_shang_emerged, true);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test("Zero-intervention default trajectory 50-year seclusion reaches a valid World Ending", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-end-auto-"));
  try {
    runCli(["save", "new", "auto1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    const med = runCli(["train", "meditate", "--years", "50"], tmpDir);
    assert.equal(med.ok, true);
    assert.equal(med.data.game_ended, true);
    assert.ok(
      ["sunmoon_unified", "wuyue_unified", "jianghu_fractured_30y", "kuihua_apocalypse"].includes(
        med.data.world_ending.id
      )
    );
    assert.ok(med.data.actual_years_elapsed <= 30);
    assert.equal(med.hud.hp, "9999/9999");
    assert.equal(med.hud.food, "—");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Post-ending lock, DM manual story ending, and clean save reset", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-end-lock-"));
  try {
    runCli(["save", "new", "l1", "--name", "林小侠", "--lang", "zh"], tmpDir);

    // 1. DM manually triggers a World Ending with custom summary
    const manualEnd = runCli(
      ["story", "ending", "sunmoon_unified", "--force", "--summary", "魔教兵不血刃一统中原，江湖从此易帜。"],
      tmpDir
    );
    assert.equal(manualEnd.ok, true);
    assert.equal(manualEnd.data.game_ended, true);
    assert.equal(manualEnd.data.world_ending.summary, "魔教兵不血刃一统中原，江湖从此易帜。");

    // 2. Further progression commands are blocked after game_ended=true
    for (const blockedCmd of [
      ["go", "west"],
      ["train", "meditate", "--years", "1"],
      ["story", "advance", "--node", "fuwei_crisis", "--status", "resolved"],
      ["story", "ending", "--trajectory", "wuyue_unified"],
    ]) {
      const res = runCli(blockedCmd, tmpDir);
      assert.equal(res.ok, false, `Expected '${blockedCmd.join(" ")}' to be blocked after ending`);
      assert.equal(res.error.code, "ACTION_FORBIDDEN_IN_ROOM");
    }

    // 2b. DM can override the ending itself via `story ending <id> [--summary "..."]`
    const overrideRes = runCli(
      ["story", "ending", "wuyue_unified", "--summary", "DM 改写结局：五岳剑派最终一统江湖。"],
      tmpDir
    );
    assert.equal(overrideRes.ok, true);
    assert.equal(overrideRes.data.world_ending.id, "wuyue_unified");
    assert.equal(overrideRes.data.world_ending.summary, "DM 改写结局：五岳剑派最终一统江湖。");

    // 3. Read-only inspection remains open
    assert.equal(runCli(["status"], tmpDir).ok, true);
    const q = runCli(["story", "query"], tmpDir);
    assert.equal(q.ok, true);
    assert.equal(q.data.game_ended, true);
    assert.equal(runCli(["story", "ending"], tmpDir).ok, true);
    assert.equal(runCli(["guide", "xiaoao"], tmpDir).ok, true);
    assert.equal(runCli(["save", "list"], tmpDir).ok, true);

    // 4. save reset --confirm cleanly resets story_db.json and unlocks gameplay
    const resetRes = runCli(["save", "reset", "--confirm"], tmpDir);
    assert.equal(resetRes.ok, true);
    const qAfter = runCli(["story", "query"], tmpDir);
    assert.equal(qAfter.data.game_ended, false);
    assert.equal(qAfter.data.world_ending, null);
    assert.equal(runCli(["go", "west"], tmpDir).ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Mortal lifespan: dynamic 70-100 roll per save, age display, seclusion mortality, and Shushan agelessness", () => {
  const worldData = loadWorldData();
  const rolledLifespans = new Set();
  for (let i = 0; i < 12; i += 1) {
    const s = createInitialSave({
      slotId: `life_${i}`,
      playerName: "凡人侠",
      attrs: { str: 20, int: 20, con: 20, dex: 20 },
      lang: "zh",
      worldData,
    });
    assert.ok(Number.isInteger(s.player.lifespan_max));
    assert.ok(s.player.lifespan_max >= 70 && s.player.lifespan_max <= 100);
    rolledLifespans.add(s.player.lifespan_max);
  }
  assert.ok(rolledLifespans.size >= 2, "Expected dynamic lifespan_max distribution across saves");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-mortal-life-"));
  try {
    // 1. Shushan Sword Immortal shows age "—" and never dies of old age
    runCli(["save", "new", "imm1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    const immStatus = runCli(["status"], tmpDir);
    assert.equal(immStatus.data.age, "—");

    const immSave = createInitialSave({
      slotId: "imm_unit",
      playerName: "楚长生",
      sect: "蜀山峨嵋",
      attrs: { str: 20, int: 20, con: 20, dex: 20 },
      lang: "zh",
      worldData,
    });
    advanceTime(immSave.world, immSave.player, 120 * KE_PER_YEAR, { inCombat: false, worldData });
    const immLife = evaluateMortalLifespan(immSave, { lang: "zh" });
    assert.equal(immLife.died, false);
    assert.equal(immLife.age, "—");

    // 2. Mortal starting at age 69 on jianghu_fractured_30y trajectory dies between 70 and 100 during 32-year seclusion
    runCli(["save", "new", "m1", "--name", "老侠客", "--age", "69", "--lang", "zh"], tmpDir);
    const stMortal = runCli(["status"], tmpDir);
    assert.equal(stMortal.data.age, 69);
    assert.equal(runCli(["story", "ending", "--trajectory", "jianghu_fractured_30y"], tmpDir).ok, true);

    const med = runCli(["train", "meditate", "--years", "32"], tmpDir);
    assert.equal(med.ok, true);
    assert.equal(med.data.game_ended, true);
    assert.equal(med.data.world_ending.id, "mortal_lifespan_end");
    assert.ok(med.data.world_ending.age_at_death >= 70 && med.data.world_ending.age_at_death <= 100);
    assert.ok(med.data.world_ending.epilogue_instruction.includes("后日谈"));
    assert.equal(runCli(["go", "west"], tmpDir).ok, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Mortal lifespan: monthly random mortality past 70 and guaranteed death at age 100", () => {
  const worldData = loadWorldData();

  // Case A: past 70, favorable roll survives, low roll (< monthlyChance) dies in that month
  const saveA = createInitialSave({
    slotId: "m_roll",
    playerName: "张老汉",
    attrs: { str: 20, int: 20, con: 20, dex: 20 },
    lang: "zh",
    worldData,
    startingAge: 75,
  });
  saveA.player.lifespan_max = 100;
  advanceTime(saveA.world, saveA.player, KE_PER_MONTH, { inCombat: false, worldData });
  const lowRollRng = { next: () => 0.001, int: (min) => min };
  const resA = evaluateMortalLifespan(saveA, { rng: lowRollRng, lang: "zh" });
  assert.equal(resA.died, true);
  assert.equal(resA.cause, "monthly_old_age_roll");
  assert.equal(resA.age, 75);
  assert.equal(resA.world_ending.id, "mortal_lifespan_end");

  // Case B: survives 95..99 when monthly rolls never trigger, but guaranteed death at 100
  const saveB = createInitialSave({
    slotId: "m_100",
    playerName: "百岁翁",
    attrs: { str: 20, int: 20, con: 20, dex: 20 },
    lang: "zh",
    worldData,
    startingAge: 95,
  });
  saveB.player.lifespan_max = 100;
  const highRollRng = { next: () => 0.99, int: (min) => min };
  // 4 years + 11 months -> age 99
  advanceTime(saveB.world, saveB.player, 4 * KE_PER_YEAR + 11 * KE_PER_MONTH, { inCombat: false, worldData });
  const res99 = evaluateMortalLifespan(saveB, { rng: highRollRng, lang: "zh" });
  assert.equal(res99.died, false);
  assert.equal(res99.age, 99);

  // +1 month -> reaches age 100 -> guaranteed automatic passing regardless of RNG
  advanceTime(saveB.world, saveB.player, KE_PER_MONTH, { inCombat: false, worldData });
  const res100 = evaluateMortalLifespan(saveB, { rng: highRollRng, lang: "zh" });
  assert.equal(res100.died, true);
  assert.equal(res100.cause, "age_100_hard_cap");
  assert.equal(res100.age, 100);
  assert.equal(res100.world_ending.id, "mortal_lifespan_end");
  assert.equal(saveB.world.flags.game_ended, true);
});

test("Two-month pre-canon calm period: peaceful Fuzhou & Hengyang on Day 1..59, canon start at Day 60 & Day 90, and preemptive intervention", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-precanon-"));
  try {
    const created = runCli(["save", "new", "pc1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    assert.equal(created.ok, true);
    assert.equal(created.context.story_graph.world_phase, "pre_canon_calm");
    assert.equal(created.context.story_graph.days_until_canon, 60);
    assert.ok(created.context.story_graph.phase_note.includes("60"));

    // Clear Qingshui exit gate on Day 1
    runCli(["go", "fly", "temple"], tmpDir);
    runCli(["fight", "bandit_boss", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);

    // Day 1-59: Xiao'er shares peaceful ambient rumors, not massacre crisis
    runCli(["go", "fly", "inn"], tmpDir);
    const talkXiaoer = runCli(["talk", "xiaoer"], tmpDir);
    assert.equal(talkXiaoer.ok, true);
    assert.ok(talkXiaoer.data.known_rumors.some((r) => r.includes("福威镖局声威正盛")));

    // Fuzhou is peaceful & thriving; Yu Canghai is NOT in Fuzhou yet; fuwei_crisis quest is blocked while dormant
    const fz = runCli(["go", "fly", "fuzhou"], tmpDir);
    assert.equal(fz.ok, true);
    const lookFz = runCli(["look"], tmpDir);
    assert.ok(lookFz.data.desc.includes("兴旺安稳气象"));
    assert.ok(lookFz.data.env_hints.includes("整装镖车"));
    assert.ok(!lookFz.data.npcs.some((n) => n.id === "yu_canghai"));
    const blockedFuweiQuest = runCli(["talk", "lin_zhennan", "quest", "fuwei_crisis"], tmpDir);
    assert.equal(blockedFuweiQuest.ok, false);
    assert.equal(blockedFuweiQuest.error.code, "QUEST_NOT_ACTIVE");

    // Yu Canghai is still at Mount Qingcheng; Fei Bin is still at Mount Song
    const qc = runCli(["go", "fly", "qingcheng"], tmpDir);
    assert.ok(qc.context.npcs.some((n) => n.id === "yu_canghai"));
    const ss = runCli(["go", "fly", "songshan_hall"], tmpDir);
    assert.ok(ss.context.npcs.some((n) => n.id === "fei_bin"));

    // Liu Manor is peaceful before Day 90; golden_basin quest is blocked while dormant
    const lm = runCli(["go", "fly", "liu_manor"], tmpDir);
    assert.ok(!lm.context.npcs.some((n) => n.id === "fei_bin"));
    const lookLm = runCli(["look"], tmpDir);
    assert.ok(lookLm.data.desc.includes("雅士清幽气象"));
    const blockedBasinQuest = runCli(["talk", "liu_zhengfeng", "quest", "golden_basin"], tmpDir);
    assert.equal(blockedBasinQuest.ok, false);
    assert.equal(blockedBasinQuest.error.code, "QUEST_NOT_ACTIVE");

    // Advance 59 days -> still in pre-canon calm (1 day remaining)
    runCli(["go", "fly", "home"], tmpDir);
    const med59 = runCli(["train", "meditate", "--days", "59"], tmpDir);
    assert.equal(med59.ok, true);
    assert.equal(med59.context.story_graph.world_phase, "pre_canon_calm");
    assert.equal(med59.context.story_graph.days_until_canon, 1);

    // Crossing Day 60 via ordinary rest (6 * 16 ke = 96 ke = 1 day) automatically triggers canon start for Fuzhou
    runCli(["go", "fly", "inn"], tmpDir);
    let day60Res = null;
    for (let i = 0; i < 6; i += 1) {
      day60Res = runCli(["rest"], tmpDir);
      assert.equal(day60Res.ok, true);
    }
    assert.equal(day60Res.context.story_graph.world_phase, "canon_unfolding");
    assert.equal(day60Res.context.story_graph.days_until_canon, 0);
    assert.ok(day60Res.data.world_events.some((e) => e.milestone === "m_canon_fuwei"));

    // At Day 60: Fuzhou switches to crisis desc & Yu Canghai has arrived; golden_basin is STILL dormant
    runCli(["go", "fly", "fuzhou"], tmpDir);
    const lookFzCrisis = runCli(["look"], tmpDir);
    assert.ok(lookFzCrisis.data.desc.includes("青城派弟子暗中窥伺"));
    assert.ok(lookFzCrisis.data.env_hints.includes("青城暗哨"));
    assert.ok(lookFzCrisis.context.npcs.some((n) => n.id === "yu_canghai"));
    const fuweiQuestOk = runCli(["talk", "lin_zhennan", "quest", "fuwei_crisis"], tmpDir);
    assert.equal(fuweiQuestOk.ok, true);
    runCli(["go", "fly", "liu_manor"], tmpDir);
    assert.equal(runCli(["talk", "liu_zhengfeng", "quest", "golden_basin"], tmpDir).ok, false);

    // Advance 30 days to Day 90 -> Fei Bin relocates from Songshan to Liu Manor and golden_basin unlocks
    runCli(["go", "fly", "home"], tmpDir);
    const med30 = runCli(["train", "meditate", "--days", "30"], tmpDir);
    assert.equal(med30.ok, true);
    assert.ok(med30.data.world_events.some((e) => e.milestone === "m_canon_golden_basin"));

    runCli(["go", "fly", "liu_manor"], tmpDir);
    const lookLmCrisis = runCli(["look"], tmpDir);
    assert.ok(lookLmCrisis.data.desc.includes("金盆与清泉"));
    assert.ok(lookLmCrisis.context.npcs.some((n) => n.id === "fei_bin"));
    const basinQuestOk = runCli(["talk", "liu_zhengfeng", "quest", "golden_basin"], tmpDir);
    assert.equal(basinQuestOk.ok, true);

    // Preemptive intervention branch: slaying Yu Canghai at Qingcheng BEFORE Day 60 spares Fuzhou forever
    runCli(["save", "new", "pc2", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    runCli(["go", "fly", "temple"], tmpDir);
    runCli(["fight", "bandit_boss", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
    runCli(["go", "fly", "qingcheng"], tmpDir);
    for (let i = 0; i < 4; i += 1) {
      const f = runCli(["fight", "yu_canghai", "--mode", "kill", "--stance", "aggro", "--action", "yujian"], tmpDir);
      if (f.data.outcome === "kill_win") break;
    }
    const qAfterPreempt = runCli(["story", "query", "--node", "fuwei_crisis"], tmpDir);
    assert.equal(qAfterPreempt.data.nodes[0].status, "resolved");
    assert.equal(qAfterPreempt.data.nodes[0].current_outcome, "fuwei_saved");

    runCli(["go", "fly", "home"], tmpDir);
    runCli(["train", "meditate", "--days", "190"], tmpDir);
    const qAfterWait = runCli(["story", "query", "--node", "fuwei_crisis"], tmpDir);
    assert.equal(qAfterWait.data.nodes[0].current_outcome, "fuwei_saved");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("14-region Jianghu sandbox expansion: all 14 destinations have connected multi-room grids, symmetric exits, and regional ASCII/SVG maps", async () => {
  const { loadWorldData } = await import("../src/data.js");
  const { renderAsciiMap, renderSvgMap } = await import("../src/map.js");
  const world = loadWorldData();

  const expectedRegions = [
    "fuzhou",
    "hengyang",
    "huashan",
    "luoyang",
    "shaolin",
    "songshan",
    "meizhuang",
    "heimuya",
    "wudang",
    "junshan",
    "wuduling",
    "beiyue_hengshan",
    "taishan",
    "qingcheng",
  ];

  const opposite = { north: "south", south: "north", east: "west", west: "east" };
  const deltas = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

  for (const reg of expectedRegions) {
    const rooms = world.rooms.filter((r) => r.region === reg);
    assert.ok(rooms.length >= 6, `Region ${reg} should have at least 6 rooms, got ${rooms.length}`);

    const hubs = rooms.filter((r) => r.is_hub);
    assert.equal(hubs.length, 1, `Region ${reg} should have exactly 1 travel hub`);
    const hub = hubs[0];

    const coords = new Set();
    for (const r of rooms) {
      assert.deepEqual(r.world_coord, hub.world_coord, `Room ${r.id} shares region world_coord`);
      const key = `${r.coord.x},${r.coord.y}`;
      assert.ok(!coords.has(key), `Duplicate local coord ${key} in region ${reg}`);
      coords.add(key);

      for (const [dir, tid] of Object.entries(r.exits)) {
        const target = world.roomsById[tid];
        assert.ok(target, `Target ${tid} exists`);
        assert.equal(target.region, reg, `Exit ${r.id}.${dir} stays within region ${reg}`);
        assert.equal(target.exits[opposite[dir]], r.id, `Symmetric exit ${r.id} <-> ${tid}`);
        const [dx, dy] = deltas[dir];
        assert.equal(target.coord.x - r.coord.x, dx, `Grid dx for ${r.id}.${dir}`);
        assert.equal(target.coord.y - r.coord.y, dy, `Grid dy for ${r.id}.${dir}`);
      }
    }

    // BFS reachability from hub
    const visited = new Set([hub.id]);
    const queue = [hub.id];
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const nxt of Object.values(world.roomsById[cur].exits)) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    assert.equal(visited.size, rooms.length, `All rooms in ${reg} must be reachable from ${hub.id}`);

    // Regional ASCII & SVG maps render cleanly
    const allIds = rooms.map((r) => r.id);
    const ascii = renderAsciiMap(world, allIds, hub.id, "zh");
    assert.ok(ascii.includes(`[*${hub.name.zh}*]`), `ASCII map highlights hub ${hub.id}`);
    const svg = renderSvgMap(world, allIds, hub.id, "en");
    assert.ok(svg.includes("Xiaoao Jianghu World Map"), `SVG map preserves title for ${reg}`);
    assert.ok(svg.includes("#b83b2a"), `SVG map highlights current room in ${reg}`);
  }

  // Spot-check key user-requested Fuzhou & Luoyang landmarks
  for (const id of [
    "fuzhou_teahouse",
    "fuzhou_street",
    "fuzhou_inn",
    "fuzhou_pharmacy",
    "fuzhou_wharf",
    "fuzhou_temple",
    "xiangyang_lane",
    "luoyang_street",
    "luoyang_inn",
    "luoyang_pharmacy",
    "luoyang_teahouse",
    "luoyang_wang_manor",
    "luoyang_wharf",
    "luoyang_yang_temple",
  ]) {
    assert.ok(world.roomsById[id], `Key landmark ${id} must exist`);
  }
});

test("Hidden secret landmarks: Siguo Cliff secret cave & Feng Qingyang + Xiangyang Lane Old House unlock paths", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-secrets-"));
  try {
    runCli(["save", "new", "sec1", "--name", "楚长生", "--sect", "蜀山峨嵋"], tmpDir);
    const wFile = path.join(tmpDir, ".llmd", "saves", "sec1", "world.json");
    const w0 = JSON.parse(fs.readFileSync(wFile, "utf8"));
    w0.flags.boss_defeated = true;
    w0.npcs.bandit_boss.alive = false;
    fs.writeFileSync(wFile, JSON.stringify(w0, null, 2));

    // 1. Siguo Cliff before discovery: cave exit & Feng Qingyang both hidden and non-interactable
    runCli(["go", "fly", "siguo_cliff"], tmpDir);
    const lookBefore = runCli(["look"], tmpDir);
    assert.equal(lookBefore.ok, true);
    assert.ok(!lookBefore.data.exits.some((e) => e.room_id === "huashan_cave"), "huashan_cave exit must be hidden before discovery");
    assert.ok(!lookBefore.data.npcs.some((n) => n.id === "feng_qingyang"), "feng_qingyang must be hidden before discovery");
    assert.ok(!lookBefore.context.ascii_map.includes("秘洞"), "ASCII map must not leak huashan_cave before discovery");
    assert.equal(runCli(["go", "north"], tmpDir).ok, false, "Cannot walk north into undiscovered huashan_cave");
    assert.equal(runCli(["go", "fly", "huashan_cave"], tmpDir).ok, false, "Cannot fly into undiscovered huashan_cave");
    assert.equal(runCli(["talk", "feng_qingyang"], tmpDir).ok, false, "Cannot talk to hidden feng_qingyang");

    // 2. Spend 1 shichen (8 ke) carefully searching Siguo Cliff -> discovers cave & reveals Feng Qingyang
    const searchRes = runCli(["look", "--search"], tmpDir);
    assert.equal(searchRes.ok, true);
    assert.equal(searchRes.data.ke_elapsed, 8);
    assert.equal(searchRes.data.found_secret, true);
    assert.equal(searchRes.data.discovery.unlocked_room, "huashan_cave");
    assert.equal(searchRes.data.discovery.revealed_npc, "feng_qingyang");
    assert.ok(searchRes.context.exits.includes("north"), "north exit to huashan_cave now visible");
    assert.ok(searchRes.context.npcs.some((n) => n.id === "feng_qingyang"), "feng_qingyang now visible at siguo_cliff");

    const enterCave = runCli(["go", "north"], tmpDir);
    assert.equal(enterCave.ok, true);
    assert.equal(enterCave.context.room_id, "huashan_cave");

    // 3. Fuzhou Xiangyang Lane before unlock: east exit hidden & blocked
    runCli(["go", "fly", "fuzhou"], tmpDir);
    const fzBefore = runCli(["look"], tmpDir);
    assert.ok(!fzBefore.data.exits.some((e) => e.room_id === "xiangyang_lane"), "xiangyang_lane exit must be hidden before unlock");
    assert.equal(runCli(["go", "east"], tmpDir).ok, false, "Cannot walk east into locked xiangyang_lane");
    assert.equal(runCli(["go", "fly", "xiangyang_lane"], tmpDir).ok, false, "Cannot fly into locked xiangyang_lane");

    // 4. Saving Lin Zhennan family (fuwei_saved) + talking to Lin Pingzhi gratefully unlocks Xiangyang Lane
    runCli(["event-effect", "--branch", "fuwei_saved"], tmpDir);
    const talkPingzhi = runCli(["talk", "lin_pingzhi"], tmpDir);
    assert.equal(talkPingzhi.ok, true);
    assert.ok(talkPingzhi.context.exits.includes("east"), "xiangyang_lane unlocked after saving Lin family and talking to Lin Pingzhi");
    const enterXiangyang = runCli(["go", "east"], tmpDir);
    assert.equal(enterXiangyang.ok, true);
    assert.equal(enterXiangyang.context.room_id, "xiangyang_lane");

    // 5. Companion Linghu Chong unlock paths (both Siguo Cliff & Xiangyang Lane)
    runCli(["save", "new", "sec2", "--name", "楚长生", "--sect", "蜀山峨嵋"], tmpDir);
    const wFile2 = path.join(tmpDir, ".llmd", "saves", "sec2", "world.json");
    const w2 = JSON.parse(fs.readFileSync(wFile2, "utf8"));
    w2.flags.boss_defeated = true;
    w2.npcs.bandit_boss.alive = false;
    w2.npcs.linghu_chong.affinity = 50;
    w2.npcs.linghu_chong.is_companion = true;
    fs.writeFileSync(wFile2, JSON.stringify(w2, null, 2));

    runCli(["go", "fly", "siguo_cliff"], tmpDir);
    const drinkSiguo = runCli(["talk", "linghu_chong"], tmpDir);
    assert.equal(drinkSiguo.ok, true);
    assert.ok(drinkSiguo.context.npcs.some((n) => n.id === "feng_qingyang"), "Drinking with high-affinity Linghu Chong on Siguo Cliff reveals Feng Qingyang");

    runCli(["go", "fly", "fuzhou_temple"], tmpDir);
    const templeLinghu = runCli(["talk", "linghu_chong"], tmpDir);
    assert.equal(templeLinghu.ok, true);
    assert.ok(templeLinghu.context.story_state.resolved_branches.includes("xiangyang_lane_unlocked"), "Traveling with Linghu Chong in Fuzhou unlocks Xiangyang Lane");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Full Xiaoao Jianghu canon hard hooks: Mu Gaofeng rescue, Huiyan Yilin, Day 105 Siguo penance, Luzhu Qin, Meizhuang jailbreak, Shaolin siege, Dingxian entrust & Heimuya assault", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-xiaoao-"));
  try {
    const slot = "t_canon_hooks";
    const created = runCli(["save", "new", slot, "--name", "楚长生", "--sect", "蜀山峨嵋"], tmpDir);
    assert.equal(created.ok, true);

    // De-spoiler check on siguo_sword quest
    const questsRaw = fs.readFileSync(path.join(process.cwd(), "src", "data", "quests.json"), "utf8");
    const siguoQ = JSON.parse(questsRaw).find((q) => q.id === "siguo_sword");
    assert.ok(siguoQ);
    assert.equal(siguoQ.desc.zh.includes("风清扬"), false);
    assert.equal(siguoQ.desc.zh.includes("独孤九剑"), false);

    // Unlock Qingshui gate
    runCli(["go", "fly", "temple"], tmpDir);
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "yujian"], tmpDir);
      if (f.ok && !f.context?.active_combat) break;
    }

    // 1. Defeat Mu Gaofeng in Hengyang -> lin_pingzhi_rescued + xiangyang_lane_unlocked
    const flyHengStreet = runCli(["go", "fly", "hengyang_street"], tmpDir);
    assert.equal(flyHengStreet.ok, true);
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "mu_gaofeng", "--mode", "kill", "--action", "yujian"], tmpDir);
      if (f.ok && !f.context?.active_combat) break;
    }
    const st1 = runCli(["status"], tmpDir);
    assert.equal(st1.context.story_state.resolved_branches.includes("lin_pingzhi_rescued"), true);
    assert.equal(st1.context.story_state.resolved_branches.includes("xiangyang_lane_unlocked"), true);

    // 2. Defeat Tian Boguang at Hengyang -> huiyan_yilin_saved
    runCli(["go", "fly", "hengyang"], tmpDir);
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "tian_boguang", "--mode", "kill", "--action", "yujian"], tmpDir);
      if (f.ok && !f.context?.active_combat) break;
    }
    const st2 = runCli(["status"], tmpDir);
    assert.equal(st2.context.story_state.resolved_branches.includes("huiyan_yilin_saved"), true);

    // 3. Day 105 autonomous milestone -> Linghu Chong moves to siguo_cliff + linghu_siguo_punished
    runCli(["train", "meditate", "--days", "110"], tmpDir);
    const lhcProfile = runCli(["story", "query", "--npc", "linghu_chong"], tmpDir);
    assert.equal(lhcProfile.ok, true);
    assert.equal(lhcProfile.data.npc_profile.room_id, "siguo_cliff");
    assert.equal(lhcProfile.context.story_state.resolved_branches.includes("linghu_siguo_punished"), true);

    // 4. Luzhu Lane Qin bond -> luzhu_qin_met
    runCli(["event-effect", "--affinity", "linghu_chong:40"], tmpDir);
    runCli(["go", "fly", "luoyang"], tmpDir);
    const talkYing = runCli(["talk", "ren_yingying"], tmpDir);
    assert.equal(talkYing.ok, true);
    assert.equal(talkYing.context.story_state.resolved_branches.includes("luzhu_qin_met"), true);

    // 5. Plum Manor jailbreak -> meizhuang_cleared + talk ren_woxing -> ren_woxing_freed
    runCli(["event-effect", "--branch", "meizhuang_cleared"], tmpDir);
    runCli(["go", "fly", "meizhuang_dungeon"], tmpDir);
    const talkRen = runCli(["talk", "ren_woxing"], tmpDir);
    assert.equal(talkRen.ok, true);
    assert.equal(talkRen.context.story_state.resolved_branches.includes("ren_woxing_freed"), true);

    // 6. Shaolin siege -> talk fangzheng at shaolin -> shaolin_siege_started; defeat zuo_lengchan -> shaolin_three_duels
    runCli(["go", "fly", "shaolin"], tmpDir);
    const talkFang = runCli(["talk", "fangzheng"], tmpDir);
    assert.equal(talkFang.ok, true);
    assert.equal(talkFang.context.story_state.resolved_branches.includes("shaolin_siege_started"), true);
    runCli(["go", "fly", "songshan_junji"], tmpDir);
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "zuo_lengchan", "--mode", "kill", "--action", "yujian"], tmpDir);
      if (f.ok && !f.context?.active_combat) break;
    }
    const st3 = runCli(["status"], tmpDir);
    assert.equal(st3.context.story_state.resolved_branches.includes("shaolin_three_duels"), true);

    // 7. Hengshan Dingxian entrust -> hengshan_abbot_entrust
    runCli(["go", "fly", "beiyue_hengshan"], tmpDir);
    const talkDing = runCli(["talk", "dingxian"], tmpDir);
    assert.equal(talkDing.ok, true);
    assert.equal(talkDing.context.story_state.resolved_branches.includes("hengshan_abbot_entrust"), true);

    // 8. Black Wood Cliff assault -> heimuya_assault
    runCli(["go", "fly", "heimuya"], tmpDir);
    const talkXiang = runCli(["talk", "xiang_wentian"], tmpDir);
    assert.equal(talkXiang.ok, true);
    assert.equal(talkXiang.context.story_state.resolved_branches.includes("heimuya_assault"), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DM dynamic temporary roadside sandbox (story scene): preset & custom creation, map rendering, movement, NPC relocation, go leave, and clean teardown", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-xiaoao-"));
  try {
    const slot = "t_temp_scene";
    const created = runCli(["save", "new", slot, "--name", "楚长生", "--sect", "蜀山峨嵋"], tmpDir);
    assert.equal(created.ok, true);

    // Unlock Qingshui gate & travel to huashan
    runCli(["go", "fly", "temple"], tmpDir);
    for (let i = 0; i < 6; i += 1) {
      const f = runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "yujian"], tmpDir);
      if (f.ok && !f.context?.active_combat) break;
    }
    runCli(["go", "fly", "huashan"], tmpDir);

    // 1. Create preset 3-room roadside sandbox and enter immediately
    const sc1 = runCli([
      "story", "scene", "create",
      "--id", "yaowang_miao",
      "--name", "药王庙荒郊",
      "--anchor", "huashan",
      "--enter",
    ], tmpDir);
    assert.equal(sc1.ok, true, JSON.stringify(sc1));
    assert.equal(sc1.data.scene.id, "yaowang_miao");
    assert.equal(sc1.data.scene.rooms.length, 3);
    assert.equal(sc1.context.room_id, "scene_yaowang_miao_entry");
    assert.ok(sc1.context.ascii_map.includes("药王庙荒郊"));

    // Move inside temporary sandbox & relocate NPC into it
    const mvSouth = runCli(["go", "south"], tmpDir);
    assert.equal(mvSouth.ok, true);
    assert.equal(mvSouth.context.room_id, "scene_yaowang_miao_main");
    const moveNpc = runCli(["event-effect", "--move-npc", "yue_buqun:scene_yaowang_miao_main"], tmpDir);
    assert.equal(moveNpc.ok, true, JSON.stringify(moveNpc));
    const lookMain = runCli(["look"], tmpDir);
    assert.ok(lookMain.data.npcs.some((n) => n.id === "yue_buqun"));

    // Step out via go leave back to anchor huashan
    const left = runCli(["go", "leave"], tmpDir);
    assert.equal(left.ok, true);
    assert.equal(left.context.room_id, "huashan");

    // 2. Create custom JSON temporary sandbox (五霸冈)
    const customRooms = JSON.stringify([
      { id: "slope", name: "五霸冈坡道", desc: "荒冈坡道，豪客云集。", coord: { x: 0, y: 0 }, exits: { north: "summit" } },
      { id: "summit", name: "五霸冈老君庙", desc: "破败老君庙前群豪把酒言欢。", coord: { x: 0, y: -1 }, exits: {} },
    ]);
    const sc2 = runCli([
      "story", "scene", "create",
      "--id", "wubagang",
      "--name", "五霸冈",
      "--anchor", "luoyang",
      "--rooms", customRooms,
      "--enter",
    ], tmpDir);
    assert.equal(sc2.ok, true, JSON.stringify(sc2));
    assert.equal(sc2.context.room_id, "scene_wubagang_slope");

    // Auto-mirrored bidirectional movement
    const toSummit = runCli(["go", "north"], tmpDir);
    assert.equal(toSummit.ok, true);
    assert.equal(toSummit.context.room_id, "scene_wubagang_summit");
    const backSlope = runCli(["go", "south"], tmpDir);
    assert.equal(backSlope.ok, true);
    assert.equal(backSlope.context.room_id, "scene_wubagang_slope");

    // List active scenes
    const listed = runCli(["story", "scene", "list"], tmpDir);
    assert.equal(listed.ok, true);
    assert.equal(listed.data.active_scenes.length, 2);

    // Close both scenes and verify safe return of player & relocated NPCs
    const closed2 = runCli(["story", "scene", "close", "wubagang"], tmpDir);
    assert.equal(closed2.ok, true);
    assert.equal(closed2.data.player_returned, true);
    assert.equal(closed2.context.room_id, "luoyang");

    const closed1 = runCli(["story", "scene", "close", "yaowang_miao"], tmpDir);
    assert.equal(closed1.ok, true);
    assert.ok(closed1.data.returned_npcs.some((r) => r.npc_id === "yue_buqun"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Anti-drift DM hard guardrails: branch prerequisites, hidden Feng Qingyang lock, 2-scene cap, premature ending block, and per-turn canon_guardrail", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-guardrail-"));
  try {
    const created = runCli(["save", "new", "g_guard", "--name", "守约侠", "--lang", "zh"], tmpDir);
    assert.equal(created.ok, true);
    assert.ok(created.context.story_state.canon_guardrail.includes("内核硬锚点"));
    assert.ok(created.context.story_state.canon_guardrail.includes("缓冲期"));
    assert.ok(created.context.story_state.canon_guardrail.includes("思过崖秘洞/风清扬"));

    const earlyEnd = runCli(["story", "ending", "sunmoon_unified"], tmpDir);
    assert.equal(earlyEnd.ok, false);
    assert.equal(earlyEnd.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    const badMoveFeng = runCli(["event-effect", "--move-npc", "feng_qingyang:huashan"], tmpDir);
    assert.equal(badMoveFeng.ok, false);
    assert.equal(badMoveFeng.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    assert.equal(runCli(["event-effect", "--branch", "palace_unlocked"], tmpDir).ok, false);
    assert.equal(runCli(["event-effect", "--branch", "siguo_cave_found"], tmpDir).ok, false);

    const worldPath = path.join(tmpDir, ".llmd", "saves", "g_guard", "world.json");
    const w = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    w.flags.boss_defeated = true;
    w.npcs.bandit_boss.alive = false;
    fs.writeFileSync(worldPath, JSON.stringify(w, null, 2));

    assert.equal(runCli(["event-effect", "--branch", "shaolin_siege_started"], tmpDir).ok, false);
    assert.equal(runCli(["event-effect", "--branch", "heimuya_assault"], tmpDir).ok, false);
    assert.equal(runCli(["event-effect", "--branch", "palace_unlocked"], tmpDir).ok, false);

    assert.equal(runCli(["story", "scene", "create", "--id", "s1", "--name", "半路一", "--anchor", "road"], tmpDir).ok, true);
    assert.equal(runCli(["story", "scene", "create", "--id", "s2", "--name", "半路二", "--anchor", "road"], tmpDir).ok, true);
    const s3 = runCli(["story", "scene", "create", "--id", "s3", "--name", "半路三", "--anchor", "road"], tmpDir);
    assert.equal(s3.ok, false);
    assert.ok(s3.error.reason.includes("2"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("City Yamen bounty boards & Escort Agencies (护镖/寻镖): local Yamen direct settle, Recover Bandit Lair + fight + search + return cleanup, Escort ambush/peaceful auto-settle, 7-day refresh", async () => {
  const { loadWorldData } = await import("../src/data.js");
  const worldData = loadWorldData();

  assert.equal(worldData.rooms.length, 115);
  assert.equal(worldData.npcs.length, 54);

  const expectedFacilities = [
    ["fuzhou_yamen", "yamen", "yamen_head_fuzhou"],
    ["fuzhou", "escort", "lin_zhennan"],
    ["hengyang_yamen", "yamen", "yamen_head_hengyang"],
    ["hengyang_escort", "escort", "escort_head_hengyang"],
    ["luoyang_yamen", "yamen", "yamen_head_luoyang"],
    ["luoyang_escort", "escort", "escort_head_luoyang"],
    ["hangzhou_yamen", "yamen", "yamen_head_hangzhou"],
    ["hangzhou_escort", "escort", "escort_head_hangzhou"],
  ];
  for (const [roomId, fType, npcId] of expectedFacilities) {
    const room = worldData.roomsById[roomId];
    assert.ok(room, `Missing room ${roomId}`);
    assert.equal(room.facility_type, fType, `Room ${roomId} facility_type`);
    const npc = worldData.npcsById[npcId];
    assert.ok(npc, `Missing chief NPC ${npcId}`);
    assert.equal(npc.room_id, roomId, `NPC ${npcId} should be in ${roomId}`);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-boards-"));
  try {
    // Use Shushan Sword Immortal so combat finishes cleanly and we can test all 3 rules deterministically
    runCli(["save", "new", "bd1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    const playerPath = path.join(tmpDir, ".llmd/saves/bd1/player.json");
    const worldPath = path.join(tmpDir, ".llmd/saves/bd1/world.json");

    // Unlock Qingshui exit gate so go travel works
    const wInit = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    wInit.flags.boss_defeated = true;
    fs.writeFileSync(worldPath, JSON.stringify(wInit, null, 2));

    // =========================================================================
    // RULE 1: Yamen bounty is strictly local to its city & settles directly anywhere in that city
    // =========================================================================
    const p1 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p1.room_id = "fuzhou_yamen";
    p1.silver = 100;
    fs.writeFileSync(playerPath, JSON.stringify(p1, null, 2));

    const lookYamen = runCli(["look"], tmpDir);
    assert.equal(lookYamen.ok, true);
    assert.equal(lookYamen.data.facility_type, "yamen");
    assert.equal(lookYamen.data.notice_board.cycle, 0);
    assert.equal(lookYamen.data.notice_board.days_until_refresh, 7);
    assert.equal(lookYamen.data.notice_board.tasks.length, 3);

    const listYamen = runCli(["story", "board", "list"], tmpDir);
    assert.equal(listYamen.ok, true);
    assert.ok(listYamen.data.board.tasks.every((t) => t.local_only_city === true && t.target_city === "fuzhou"));
    const firstBounty = listYamen.data.board.tasks[0];
    const silverBeforeBounty = listYamen.hud.silver;

    const accYamen = runCli(["story", "board", "accept", firstBounty.task_id], tmpDir);
    assert.equal(accYamen.ok, true);
    assert.ok(accYamen.data.bounty_npc_id, "accepting Yamen bounty must spawn a real target NPC");
    assert.ok(accYamen.data.bounty_room_id, "accepting Yamen bounty must report target room_id");
    assert.equal(accYamen.data.target_present_now, true);

    // Premature complete before apprehending the spawned target NPC must be blocked
    const prematureYamen = runCli(["story", "board", "complete", firstBounty.task_id], tmpDir);
    assert.equal(prematureYamen.ok, false);

    // Move to the spawned target room in Fuzhou -> look MUST immediately show the live fugitive NPC!
    const pBounty = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pBounty.room_id = accYamen.data.bounty_room_id;
    fs.writeFileSync(playerPath, JSON.stringify(pBounty, null, 2));
    const lookTargetRoom = runCli(["look"], tmpDir);
    assert.equal(lookTargetRoom.ok, true);
    assert.ok(
      (lookTargetRoom.data.npcs || []).some((n) => n.id === accYamen.data.bounty_npc_id),
      "spawned Yamen fugitive NPC must be visible on look right away"
    );

    // Defeat the fugitive -> MUST auto-settle local Yamen bounty immediately without returning to Yamen!
    let fightYamen = null;
    for (let i = 0; i < 6; i += 1) {
      fightYamen = runCli(["fight", accYamen.data.bounty_npc_id, "--mode", "kill", "--action", "yujian"], tmpDir);
      assert.equal(fightYamen.ok, true);
      if (fightYamen.events.some((e) => e.type === "BOARD_YAMEN_COMPLETED")) break;
    }
    const yamenEv = fightYamen.events.find((e) => e.type === "BOARD_YAMEN_COMPLETED");
    assert.ok(yamenEv, "defeating Yamen fugitive must immediately emit BOARD_YAMEN_COMPLETED");
    assert.equal(yamenEv.rewards.silver, firstBounty.silver_reward);
    assert.equal(yamenEv.rewards.chief_npc_id, "yamen_head_fuzhou");
    assert.ok(yamenEv.rewards.bonus_item?.id);
    assert.ok(fightYamen.hud.silver >= silverBeforeBounty + firstBounty.silver_reward);
    const wAfterYamen = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    assert.equal(wAfterYamen.dynamic_npcs?.[accYamen.data.bounty_npc_id], undefined, "Yamen target NPC should be cleaned up");

    // =========================================================================
    // RULE 2: Escort Recover (寻镖) -> temp Bandit Lair -> fight bandit -> look --search for Lost Cargo -> return to Escort Agency -> settle & remove lair
    // =========================================================================
    // Find a recover task on one of the 4 escort agencies (guaranteed across 4 boards)
    let recoverTask = null;
    let recoverAgencyRoom = null;
    for (const agencyRoom of ["fuzhou", "hengyang_escort", "luoyang_escort", "hangzhou_escort"]) {
      const pTmp = JSON.parse(fs.readFileSync(playerPath, "utf8"));
      pTmp.room_id = agencyRoom;
      fs.writeFileSync(playerPath, JSON.stringify(pTmp, null, 2));
      const bList = runCli(["story", "board", "list"], tmpDir);
      const found = bList.data.board.tasks.find((t) => t.category === "recover");
      if (found) {
        recoverTask = found;
        recoverAgencyRoom = agencyRoom;
        break;
      }
    }
    assert.ok(recoverTask, "At least one city escort agency should offer a recover (寻镖) task");

    const accRecover = runCli(["story", "board", "accept", recoverTask.task_id], tmpDir);
    assert.equal(accRecover.ok, true);
    assert.equal(accRecover.data.lair_created, true);
    const lairSceneId = accRecover.data.lair_scene_id;
    const banditNpcId = accRecover.data.bandit_npc_id;
    assert.ok(lairSceneId && banditNpcId);

    // Enter temporary Bandit Lair and move into hideout
    assert.equal(runCli(["story", "scene", "enter", lairSceneId], tmpDir).ok, true);
    assert.equal(runCli(["go", "south"], tmpDir).ok, true);

    // Search BEFORE defeating bandit -> blocked, must NOT grant Lost Cargo
    const searchEarly = runCli(["look", "--search"], tmpDir);
    assert.equal(searchEarly.ok, true);
    assert.equal(searchEarly.data.found_secret, false);

    // Fight & defeat bandit in kill mode -> emits BOARD_LAIR_CLEARED hinting look --search
    let fightRes = runCli(["fight", banditNpcId, "--mode", "kill", "--action", "yujian"], tmpDir);
    assert.equal(fightRes.ok, true);
    let safety = 0;
    while (fightRes.data?.status === "ongoing" && safety < 10) {
      fightRes = runCli(["fight", banditNpcId, "--action", "yujian"], tmpDir);
      safety += 1;
    }
    assert.ok(
      (fightRes.events || []).some((e) => e.type === "BOARD_LAIR_CLEARED" && e.action_hint === "look --search"),
      "Defeating lair bandit must emit BOARD_LAIR_CLEARED prompting look --search"
    );

    // Now run look --search -> discovers & grants "失去的货物"
    const searchAfter = runCli(["look", "--search"], tmpDir);
    assert.equal(searchAfter.ok, true);
    assert.equal(searchAfter.data.found_secret, true);
    assert.equal(searchAfter.data.discovery.found_cargo, true);
    assert.equal(searchAfter.data.discovery.item_name, "失去的货物");

    // Trying to complete inside the lair MUST fail (must carry Lost Cargo back to issuing Escort Agency)
    const compInLair = runCli(["story", "board", "complete", recoverTask.task_id], tmpDir);
    assert.equal(compInLair.ok, false);

    // Leave lair -> returns to issuing Escort Agency -> complete succeeds & removes lair!
    assert.equal(runCli(["go", "leave"], tmpDir).ok, true);
    const silverBeforeRecover = runCli(["bag"], tmpDir).hud.silver;
    const compRecover = runCli(["story", "board", "complete", recoverTask.task_id], tmpDir);
    assert.equal(compRecover.ok, true);
    assert.equal(compRecover.data.completed_task.lair_closed, true);
    assert.equal(compRecover.hud.silver, silverBeforeRecover + recoverTask.silver_reward);
    assert.ok(compRecover.data.rewards.bonus_item?.id);

    // Verify temporary Bandit Lair is completely removed
    const wAfterLair = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    assert.equal(wAfterLair.temp_scenes[lairSceneId], undefined, "Bandit Lair scene must be deleted on completion");
    assert.equal(wAfterLair.dynamic_npcs[banditNpcId], undefined, "Bandit NPC must be cleaned up on completion");

    // =========================================================================
    // RULE 3: Escort Delivery (运镖) -> random ambush vs peaceful -> auto-settle at destination
    // =========================================================================
    // Find two escort tasks to test BOTH peaceful (has_ambush=false) and ambush (has_ambush=true)
    const escortTasks = [];
    for (const agencyRoom of ["fuzhou", "hengyang_escort", "luoyang_escort", "hangzhou_escort"]) {
      const pTmp = JSON.parse(fs.readFileSync(playerPath, "utf8"));
      pTmp.room_id = agencyRoom;
      fs.writeFileSync(playerPath, JSON.stringify(pTmp, null, 2));
      const bList = runCli(["story", "board", "list"], tmpDir);
      for (const t of bList.data.board.tasks) {
        if (t.category === "escort") {
          escortTasks.push({ agencyRoom, task: t });
        }
      }
      if (escortTasks.length >= 2) break;
    }
    assert.ok(escortTasks.length >= 2, "Need at least 2 escort tasks to test peaceful and ambush paths");

    // 3A. Peaceful escort (force has_ambush=false to verify peaceful auto-settlement on arrival)
    {
      const { agencyRoom, task } = escortTasks[0];
      const pTmp = JSON.parse(fs.readFileSync(playerPath, "utf8"));
      pTmp.room_id = agencyRoom;
      fs.writeFileSync(playerPath, JSON.stringify(pTmp, null, 2));
      assert.equal(runCli(["story", "board", "accept", task.task_id], tmpDir).ok, true);

      const wMod = JSON.parse(fs.readFileSync(worldPath, "utf8"));
      const act = wMod.board_state.active.find((t) => t.instance_id === task.task_id);
      assert.equal(typeof act.has_ambush, "boolean", "Escort task must randomly roll boolean has_ambush");
      act.has_ambush = false;
      fs.writeFileSync(worldPath, JSON.stringify(wMod, null, 2));

      const silverBefore = runCli(["bag"], tmpDir).hud.silver;
      const travelRes = runCli(["go", "travel", task.target_city, "--by", "walk"], tmpDir);
      assert.equal(travelRes.ok, true);
      assert.ok(
        (travelRes.events || []).some((e) => e.type === "BOARD_ESCORT_COMPLETED" && e.task_id === task.task_id),
        "Peaceful escort must auto-settle immediately on arriving at destination city"
      );
      assert.equal(travelRes.hud.silver, silverBefore + task.silver_reward);
    }

    // 3B. Ambushed escort (force has_ambush=true -> ambush spawns -> defeat hijacker -> auto-settles!)
    {
      const { agencyRoom, task } = escortTasks[1];
      const pTmp = JSON.parse(fs.readFileSync(playerPath, "utf8"));
      pTmp.room_id = agencyRoom;
      fs.writeFileSync(playerPath, JSON.stringify(pTmp, null, 2));
      assert.equal(runCli(["story", "board", "accept", task.task_id], tmpDir).ok, true);

      const wMod = JSON.parse(fs.readFileSync(worldPath, "utf8"));
      const act = wMod.board_state.active.find((t) => t.instance_id === task.task_id);
      act.has_ambush = true;
      fs.writeFileSync(worldPath, JSON.stringify(wMod, null, 2));

      const silverBefore = runCli(["bag"], tmpDir).hud.silver;
      const travelRes = runCli(["go", "travel", task.target_city, "--by", "walk"], tmpDir);
      assert.equal(travelRes.ok, true);
      const ambushEv = (travelRes.events || []).find((e) => e.type === "BOARD_ESCORT_AMBUSH");
      assert.ok(ambushEv && ambushEv.ambush_npc_id, "Ambushed escort must trigger BOARD_ESCORT_AMBUSH and spawn hijacker");

      // Cannot manually complete before defeating hijacker
      assert.equal(runCli(["story", "board", "complete", task.task_id], tmpDir).ok, false);

      // Defeat hijacker -> immediately auto-settles escort reward!
      let ambFight = runCli(["fight", ambushEv.ambush_npc_id, "--mode", "kill", "--action", "yujian"], tmpDir);
      assert.equal(ambFight.ok, true);
      let s2 = 0;
      while (ambFight.data?.status === "ongoing" && s2 < 10) {
        ambFight = runCli(["fight", ambushEv.ambush_npc_id, "--action", "yujian"], tmpDir);
        s2 += 1;
      }
      assert.ok(
        (ambFight.events || []).some((e) => e.type === "BOARD_ESCORT_COMPLETED" && e.ambush_repelled === true),
        "Defeating escort hijacker must immediately auto-settle escort reward"
      );
      assert.ok(ambFight.hud.silver >= silverBefore + task.silver_reward);
    }

    // =========================================================================
    // 7-DAY REFRESH CHECK
    // =========================================================================
    const pRef = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pRef.room_id = "fuzhou";
    fs.writeFileSync(playerPath, JSON.stringify(pRef, null, 2));
    const beforeCycle = runCli(["story", "board", "list"], tmpDir).data.board.cycle;
    assert.equal(runCli(["train", "meditate", "--days", "7"], tmpDir).ok, true);
    const after7 = runCli(["story", "board", "list"], tmpDir);
    assert.equal(after7.ok, true);
    assert.equal(after7.data.board.cycle, beforeCycle + 1);
    assert.equal(after7.data.board.tasks.length, 3);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("21-sided Jianghu Story Encounter Die (d21): 21 canon NPCs, stance/affinity GM guidance, live room presence & auto-restore", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-d21-"));
  try {
    runCli(["save", "new", "d21a", "--name", "游侠儿", "--attrs", "20,20,20,20", "--lang", "zh"], tmpDir);
    const playerPath = path.join(tmpDir, ".llmd/saves/d21a/player.json");
    const worldPath = path.join(tmpDir, ".llmd/saves/d21a/world.json");

    // Set player to Fuzhou street as a Huashan disciple with high affinity to Linghu Chong
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.room_id = "fuzhou_street";
    p.sect = "huashan";
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));

    const w = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    w.npcs.linghu_chong.affinity = 40;
    fs.writeFileSync(worldPath, JSON.stringify(w, null, 2));

    // 1. Inspect 21-face table
    const tbl = runCli(["story", "encounter", "table"], tmpDir);
    assert.equal(tbl.ok, true);
    assert.equal(tbl.data.die, "d21");
    assert.equal(tbl.data.faces.length, 21);
    assert.equal(tbl.data.faces[0].npc_id, "linghu_chong");
    assert.equal(tbl.data.faces[20].npc_id, "zuo_lengchan");

    // 2. Roll face 1 (Linghu Chong) -> appears in fuzhou_street with stance_tier = close
    const r1 = runCli(["story", "encounter", "roll", "--source", "yamen", "--roll", "1"], tmpDir);
    assert.equal(r1.ok, true);
    assert.equal(r1.data.encounter.roll, 1);
    assert.equal(r1.data.encounter.npc_id, "linghu_chong");
    assert.equal(r1.data.encounter.gm_guidance.faction_relation, "same_sect");
    assert.equal(r1.data.encounter.gm_guidance.stance_tier, "close");

    // Verify Linghu Chong is now physically present in fuzhou_street for live interaction
    const lookRes = runCli(["look"], tmpDir);
    assert.ok(lookRes.data.npcs.some((n) => n.id === "linghu_chong"), "Rolled story NPC must appear in current room");

    // 3. Leave room (go east to fuzhou) -> Linghu Chong automatically returns to his original room (hengyang)
    assert.equal(runCli(["go", "east"], tmpDir).ok, true);
    const wAfterLeave = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    assert.equal(wAfterLeave.npcs.linghu_chong.room_id, "hengyang", "Story NPC must auto-restore to original room when player leaves");
    assert.equal(wAfterLeave.active_encounter, null);

    // 4. Roll face 21 (Zuo Lengchan) against a Huashan disciple -> opposing_camp & hostile/wary stance
    const r21 = runCli(["story", "encounter", "roll", "--source", "escort", "--roll", "21"], tmpDir);
    assert.equal(r21.ok, true);
    assert.equal(r21.data.encounter.npc_id, "zuo_lengchan");
    assert.equal(r21.data.encounter.gm_guidance.faction_relation, "opposing_camp");
    assert.equal(r21.data.encounter.gm_guidance.stance_tier, "hostile");

    // 5. Random unforced d21 roll works cleanly
    const rRand = runCli(["story", "encounter", "roll", "--source", "sect_quest"], tmpDir);
    assert.equal(rRand.ok, true);
    assert.ok(rRand.data.encounter.roll >= 1 && rRand.data.encounter.roll <= 21);
    assert.ok(rRand.data.encounter.gm_guidance.directive.length > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Sect outside-sect Jianghu trials (sect mission): outer skill lv>=15 hard gate, travel target city, rewards & 7-day refresh", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-sect-mission-"));
  try {
    runCli(["save", "new", "sm1", "--name", "华山弟子", "--attrs", "20,20,20,20", "--lang", "zh"], tmpDir);
    const playerPath = path.join(tmpDir, ".llmd/saves/sm1/player.json");
    const worldPath = path.join(tmpDir, ".llmd/saves/sm1/world.json");

    // Put player at Mount Hua as a Huashan outer disciple with huashan_sword lv 10 (< 15)
    const p = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p.room_id = "huashan";
    p.sect = "huashan";
    p.silver = 100;
    p.skills.huashan_sword = { level: 10, progress: 0 };
    fs.writeFileSync(playerPath, JSON.stringify(p, null, 2));

    const w = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    w.flags.boss_defeated = true;
    w.sects = { huashan: { contribution: 10, rank: "outer", daily_chores: 0, daily_coach: 0 } };
    fs.writeFileSync(worldPath, JSON.stringify(w, null, 2));

    // 1. Check list -> gate.qualified MUST be false at lv 10
    const listLow = runCli(["sect", "mission", "list"], tmpDir);
    assert.equal(listLow.ok, true);
    assert.equal(listLow.data.gate.qualified, false);
    assert.equal(listLow.data.gate.best_outer_level, 10);
    assert.equal(listLow.data.board.missions.length, 3);
    const firstMission = listLow.data.board.missions[0];

    // Accepting at outer skill lv 10 (< 15) MUST fail with REQUIREMENT_NOT_MET
    const accBlocked = runCli(["sect", "mission", "accept", firstMission.mission_id], tmpDir);
    assert.equal(accBlocked.ok, false);
    assert.equal(accBlocked.error.code, "SKILL_REQUIREMENT_UNMET");

    // 2. Train huashan_sword to lv 15 -> gate.qualified becomes true & accept succeeds!
    const p2 = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    p2.skills.huashan_sword.level = 15;
    fs.writeFileSync(playerPath, JSON.stringify(p2, null, 2));

    const accOk = runCli(["sect", "mission", "accept", firstMission.mission_id], tmpDir);
    assert.equal(accOk.ok, true);
    assert.equal(accOk.data.gate.qualified, true);
    assert.equal(accOk.data.mission.mission_id, firstMission.mission_id);

    // 3. Cannot complete before traveling to target_city
    const compEarly = runCli(["sect", "mission", "complete"], tmpDir);
    assert.equal(compEarly.ok, false);

    // 4. Travel to target_city -> emits SECT_MISSION_TARGET_REACHED & unlocks complete
    const tr = runCli(["go", "travel", firstMission.target_city, "--by", "walk"], tmpDir);
    assert.equal(tr.ok, true);
    assert.ok(
      (tr.events || []).some((e) => e.type === "SECT_MISSION_TARGET_REACHED" && e.mission_id === firstMission.mission_id),
      "Arriving at sect trial target city must emit SECT_MISSION_TARGET_REACHED"
    );

    const compOk = runCli(["sect", "mission", "complete"], tmpDir);
    assert.equal(compOk.ok, true);
    assert.equal(compOk.data.rewards.contribution, firstMission.contribution_reward);
    assert.equal(compOk.data.rewards.silver, firstMission.silver_reward);
    assert.ok(compOk.data.rewards.bonus_item?.id);
    assert.equal(compOk.data.total_contribution, 10 + firstMission.contribution_reward);

    // 5. Advance 7 days -> cycle increments & refreshes 3 trials
    assert.equal(runCli(["train", "meditate", "--days", "7"], tmpDir).ok, true);
    const listAfter7 = runCli(["sect", "mission", "list"], tmpDir);
    assert.equal(listAfter7.ok, true);
    assert.equal(listAfter7.data.board.cycle, 1);
    assert.equal(listAfter7.data.board.missions.length, 3);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Non-lethal stealth completion (--tactic stealth): recover Lost Cargo without killing lair bandit + universal NPC stealth contest", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-stealth-"));
  try {
    const created = runCli(["save", "new", "st1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    assert.equal(created.ok, true);

    const playerPath = path.join(tmpDir, ".llmd", "saves", "st1", "player.json");
    const worldPath = path.join(tmpDir, ".llmd", "saves", "st1", "world.json");

    // 1. Universal stealth check works against non-kill static NPC (granny_zhang in alley)
    const pData = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pData.room_id = "alley";
    pData.skills = pData.skills || {};
    pData.skills.basic_dodge = { level: 80, exp: 0 };
    pData.skills.light_steps = { level: 80, exp: 0 };
    pData.enabled = pData.enabled || {};
    pData.enabled.dodge = "light_steps";
    fs.writeFileSync(playerPath, JSON.stringify(pData, null, 2));

    const staticStealth = runCli(["check", "--skill", "dodge", "--target", "granny_zhang", "--tactic", "stealth"], tmpDir);
    assert.equal(staticStealth.ok, true, "stealth check should be allowed on non-kill NPCs");
    assert.equal(staticStealth.data.tactic, "stealth");
    assert.equal(staticStealth.data.diff, "contested");
    assert.equal(staticStealth.data.stop_and_await_player, true);

    // 2. Unlock Qingshui gate & find a recover task across the 4 escort agencies
    const wGate = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    wGate.flags.boss_defeated = true;
    fs.writeFileSync(worldPath, JSON.stringify(wGate, null, 2));

    let recoverTask = null;
    for (const agencyRoom of ["fuzhou", "hengyang_escort", "luoyang_escort", "hangzhou_escort"]) {
      const pTmp = JSON.parse(fs.readFileSync(playerPath, "utf8"));
      pTmp.room_id = agencyRoom;
      fs.writeFileSync(playerPath, JSON.stringify(pTmp, null, 2));
      const listRes = runCli(["story", "board", "list"], tmpDir);
      assert.equal(listRes.ok, true);
      const found = listRes.data.board.tasks.find((task) => task.category === "recover");
      if (found) {
        recoverTask = found;
        break;
      }
    }
    assert.ok(recoverTask, "expected a recover task across escort agencies");

    const acc = runCli(["story", "board", "accept", recoverTask.task_id], tmpDir);
    assert.equal(acc.ok, true);
    assert.ok(acc.data.reference_commands?.stealth_bypass, "accept should include stealth_bypass reference command");
    const sceneId = acc.data.lair_scene_id;
    const banditId = acc.data.bandit_npc_id;

    // Enter Bandit Lair -> move south to hideout
    assert.equal(runCli(["story", "scene", "enter", sceneId], tmpDir).ok, true);
    assert.equal(runCli(["go", "south"], tmpDir).ok, true);

    // Search before stealth/kill is blocked and hints --tactic stealth
    const blockedSearch = runCli(["look", "--search"], tmpDir);
    assert.equal(blockedSearch.ok, true);
    assert.equal(blockedSearch.data.found_secret, false);
    assert.match(blockedSearch.data.note, /--tactic stealth/);

    // Perform stealth check against bandit guard
    let stealthRes = runCli(["check", "--skill", "dodge", "--target", banditId, "--tactic", "stealth"], tmpDir);
    assert.equal(stealthRes.ok, true);
    if (stealthRes.data.outcome === "FUMBLE") {
      const wData = JSON.parse(fs.readFileSync(worldPath, "utf8"));
      wData.npcs[banditId].alerted = false;
      fs.writeFileSync(worldPath, JSON.stringify(wData, null, 2));
      stealthRes = runCli(["check", "--skill", "dodge", "--target", banditId, "--tactic", "stealth"], tmpDir);
    }
    assert.ok(stealthRes.data.outcome === "SUCCESS" || stealthRes.data.outcome === "CRITICAL_SUCCESS", "expected stealth pass");
    assert.ok(stealthRes.events.some((e) => e.type === "BOARD_LAIR_STEALTH_BYPASSED"), "expected BOARD_LAIR_STEALTH_BYPASSED event");

    // Verify bandit is STILL ALIVE
    const worldJson = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    assert.equal(worldJson.npcs[banditId].alive, true, "bandit should remain alive after stealth bypass");

    // Now look --search recovers Lost Cargo without killing the bandit!
    const found = runCli(["look", "--search"], tmpDir);
    assert.equal(found.ok, true);
    assert.equal(found.data.found_secret, true);
    assert.equal(found.data.discovery.found_cargo, true);
    assert.equal(found.data.discovery.stealth_recovered, true);

    // Leave lair -> complete task at issuing Escort Agency -> rewards settled & lair deleted
    assert.equal(runCli(["go", "leave"], tmpDir).ok, true);
    const done = runCli(["story", "board", "complete", recoverTask.task_id], tmpDir);
    assert.equal(done.ok, true);
    assert.ok(done.data.rewards.silver > 0);
    const wAfter = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    assert.equal(wAfter.temp_scenes?.[sceneId], undefined, "Bandit Lair scene should be removed after completion");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("35. Legacy save NPC sub-room migration and Plum Manor dungeon gate/description", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-xiaoao-mig-"));
  try {
    runCli(["save", "new", "slot_mig", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    const worldPath = path.join(tmpDir, ".llmd", "saves", "slot_mig", "world.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    // Unlock Qingshui and simulate pre-expansion legacy NPC room_ids
    world.npcs.bandit_boss.alive = false;
    world.flags.boss_defeated = true;
    world.npcs.ren_woxing.room_id = "meizhuang";
    world.npcs.qu_yang.room_id = "liu_manor";
    world.npcs.fei_bin.room_id = "songshan";
    world.npcs.zuo_lengchan.room_id = "songshan";
    world.npcs.dongfang_bubai.room_id = "heimuya";
    world.npcs.fangsheng.room_id = "shaolin";
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2));

    // Any CLI command auto-migrates legacy NPC positions to their sub-rooms and persists world.json
    const lookRes = runCli(["look"], tmpDir);
    assert.equal(lookRes.ok, true);
    const migrated = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    assert.equal(migrated.npcs.ren_woxing.room_id, "meizhuang_dungeon");
    assert.equal(migrated.npcs.qu_yang.room_id, "hengyang_valley");
    assert.equal(migrated.npcs.fei_bin.room_id, "songshan_hall");
    assert.equal(migrated.npcs.zuo_lengchan.room_id, "songshan_junji");
    assert.equal(migrated.npcs.dongfang_bubai.room_id, "heimuya_garden");
    assert.equal(migrated.npcs.fangsheng.room_id, "shaolin_damo");

    // Before meizhuang_cleared: meizhuang_dungeon is hidden from meizhuang exits and cannot be entered
    assert.equal(runCli(["go", "fly", "meizhuang"], tmpDir).ok, true);
    const mzLook = runCli(["look"], tmpDir);
    assert.equal(mzLook.data.exits.some((e) => e.room_id === "meizhuang_dungeon"), false);
    assert.equal(runCli(["go", "north"], tmpDir).ok, false);
    assert.equal(runCli(["go", "fly", "meizhuang_dungeon"], tmpDir).ok, false);

    // Anti-spoiler check on early plain talk: Fangzheng (Day 1) must NOT leak palace_finale; Linghu Chong (Hengyang Day 1) must NOT leak siguo_sword
    assert.equal(runCli(["go", "fly", "shaolin"], tmpDir).ok, true);
    const fzEarly = runCli(["talk", "fangzheng"], tmpDir);
    assert.equal(fzEarly.ok, true);
    assert.equal((fzEarly.data.available_quests || []).some((q) => q.id === "palace_finale"), false);
    assert.equal(runCli(["talk", "fangzheng", "quest", "palace_finale"], tmpDir).ok, false);
    assert.equal(runCli(["go", "fly", "hengyang"], tmpDir).ok, true);
    const lhcEarly = runCli(["talk", "linghu_chong"], tmpDir);
    assert.equal(lhcEarly.ok, true);
    assert.equal((lhcEarly.data.available_quests || []).some((q) => q.id === "siguo_sword"), false);
    assert.equal(runCli(["go", "fly", "meizhuang"], tmpDir).ok, true);

    // Even if a legacy save was already standing inside meizhuang_dungeon before meizhuang_cleared:
    // plain talk ren_woxing works across the iron bars for background info without freeing or teaching skills
    const playerPath = path.join(tmpDir, ".llmd", "saves", "slot_mig", "player.json");
    const pObj = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    pObj.room_id = "meizhuang_dungeon";
    fs.writeFileSync(playerPath, JSON.stringify(pObj, null, 2));
    const acrossBars = runCli(["talk", "ren_woxing"], tmpDir);
    assert.equal(acrossBars.ok, true);
    assert.equal(acrossBars.data.imprisoned_across_bars, true);
    assert.ok(acrossBars.data.persona && acrossBars.data.interaction_restriction);
    assert.equal(acrossBars.data.learned_skills.length, 0);
    assert.equal(acrossBars.context.story_state.resolved_branches.includes("ren_woxing_freed"), false);
    // Action subcommands remain blocked until meizhuang_cleared
    assert.equal(runCli(["talk", "ren_woxing", "quest"], tmpDir).ok, false);
    assert.equal(runCli(["go", "south"], tmpDir).ok, true);

    // After meizhuang_cleared: dungeon unlocks, shows present-tense desc and ren_woxing
    assert.equal(runCli(["event-effect", "--branch", "meizhuang_cleared"], tmpDir).ok, true);
    assert.equal(runCli(["go", "north"], tmpDir).ok, true);
    const dLookBefore = runCli(["look"], tmpDir);
    assert.equal(dLookBefore.ok, true);
    assert.ok(dLookBefore.data.npcs.some((n) => n.id === "ren_woxing"));
    assert.match(dLookBefore.data.desc, /正被东方不败囚禁于此/);

    // Talking to ren_woxing sets ren_woxing_freed and switches room description to unlocked_desc
    const talkRwx = runCli(["talk", "ren_woxing"], tmpDir);
    assert.equal(talkRwx.ok, true);
    const dLookAfter = runCli(["look"], tmpDir);
    assert.match(dLookAfter.data.desc, /任我行已脱困重出江湖/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
