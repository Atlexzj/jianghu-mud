import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { clampImmortalHp, SHUSHAN_PILL_IDS } from "../src/shushan.js";
import { loadWorldData } from "../src/data.js";
import { evaluateMortalLifespan } from "../src/story_db.js";
import { advanceTime, KE_PER_YEAR } from "../src/time.js";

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

test("Shushan Sword Immortal: 9999/9999 stats, culinary-only food, 1-shichen meditation restore, immunities, and ceiling-effect combat", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-shushan-"));
  try {
    // 1. Trigger Shushan Sword Immortal on save new
    const created = runCli(
      ["save", "new", "s1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"],
      tmpDir
    );
    assert.equal(created.ok, true);
    assert.equal(created.hud.hp, "9999/9999");
    assert.equal(created.hud.neili, "9999/9999");
    assert.equal(created.hud.jingli, "9999/9999");
    assert.equal(created.hud.food, "—");
    assert.equal(created.hud.title, "蜀山剑仙");

    // 2. Status displays 9999/9999, attrs & food "—", identity, and immunities
    const st = runCli(["status"], tmpDir);
    assert.equal(st.ok, true);
    assert.deepEqual(st.data.attrs, { str: "—", int: "—", con: "—", dex: "—" });
    assert.equal(st.data.max_skill_level, 60);
    assert.equal(st.data.stats.hp, 9999);
    assert.equal(st.data.stats.hp_max, 9999);
    assert.equal(st.data.stats.neili, 9999);
    assert.equal(st.data.stats.neili_max, 9999);
    assert.equal(st.data.stats.jingli, 9999);
    assert.equal(st.data.stats.jingli_max, 9999);
    assert.equal(st.data.stats.food, "—");
    assert.equal(st.data.identity.id, "shushan_sword_immortal");
    assert.equal(st.data.identity.origin_world, "蜀山剑侠传");
    assert.ok(st.data.immunities.includes("hunger"));
    assert.ok(st.data.immunities.includes("severe_injury"));
    assert.ok(st.data.immunities.includes("near_death"));
    assert.ok(st.data.immunities.includes("negative_status"));

    // 3. Eating/drinking is culinary-only and does not touch food
    const eatRes = runCli(["use", "ration"], tmpDir);
    assert.equal(eatRes.ok, true);
    assert.equal(eatRes.data.culinary_only, true);
    assert.equal(eatRes.data.food_gained, 0);
    assert.equal(eatRes.hud.food, "—");

    const drinkRes = runCli(["use", "water_flask"], tmpDir);
    assert.equal(drinkRes.ok, true);
    assert.equal(drinkRes.data.culinary_only, true);
    assert.equal(drinkRes.data.food_gained, 0);
    assert.equal(drinkRes.hud.food, "—");

    // 4. Sword flight + out-of-combat Daoist spells
    const flyRes = runCli(["go", "fly", "temple"], tmpDir);
    assert.equal(flyRes.ok, true);
    assert.equal(flyRes.hud.room_name, "城郊破庙");
    assert.equal(flyRes.hud.food, "—");

    // 4b. Heavenly Eye Sense (tianyan): must specify in-room target, never reveals whole map or distant bosses
    const eyeNoTarget = runCli(["exert", "tianyan"], tmpDir);
    assert.equal(eyeNoTarget.ok, false);
    assert.equal(eyeNoTarget.error.code, "INVALID_ARGS");
    assert.equal(eyeNoTarget.hud.neili, "9994/9999");

    const eyeRemote = runCli(["exert", "tianyan", "huang_shang"], tmpDir);
    assert.equal(eyeRemote.ok, false);
    assert.equal(eyeRemote.error.code, "ENTITY_NOT_FOUND");

    const eyeRes = runCli(["exert", "tianyan", "bandit_boss"], tmpDir);
    assert.equal(eyeRes.ok, true);
    assert.equal(eyeRes.data.spell_id, "tianyan");
    assert.equal(eyeRes.data.target_npc, "bandit_boss");
    assert.equal(eyeRes.data.target_status.id, "bandit_boss");
    assert.equal(eyeRes.data.target_status.effective_level, 22);
    assert.ok(typeof eyeRes.data.target_status.attrs.str === "number");
    assert.ok(typeof eyeRes.data.target_status.attrs.int === "number");
    assert.ok(typeof eyeRes.data.target_status.attrs.con === "number");
    assert.ok(typeof eyeRes.data.target_status.attrs.dex === "number");
    assert.ok(typeof eyeRes.data.target_status.attrs.fuyuan === "number");
    assert.ok(typeof eyeRes.data.target_status.exp === "number");
    assert.ok(typeof eyeRes.data.target_status.potential === "number");
    assert.ok(eyeRes.data.target_status.stats.hp_max > 0);
    assert.equal(eyeRes.data.target_status.knows_immortal, true);
    assert.equal(eyeRes.data.revealed_npcs, undefined);
    assert.equal(eyeRes.context.ascii_map.includes("深宫"), false);

    // 5. Severe injury / near-death immunity (clampImmortalHp floor = 50% of hp_max)
    const mockImmortal = { origin_tag: "shushan_sword_immortal", stats: { hp: 9999, hp_max: 9999 } };
    assert.equal(clampImmortalHp(mockImmortal, -5000), 5000);
    assert.equal(clampImmortalHp(mockImmortal, 0), 5000);
    assert.equal(clampImmortalHp(mockImmortal, 9969), 9969);

    const hurtRes = runCli(["event-effect", "--hp", "-30", "--note", "测试剑气反震"], tmpDir);
    assert.equal(hurtRes.ok, true);
    assert.equal(hurtRes.hud.hp, "9969/9999");

    // 6. 1-shichen meditation restores HP, Neili, and Jingli completely to 9999/9999
    runCli(["go", "fly", "home"], tmpDir);
    const medRes = runCli(["train", "meditate", "--shichen", "1"], tmpDir);
    assert.equal(medRes.ok, true);
    assert.equal(medRes.data.full_restore, true);
    assert.equal(medRes.hud.hp, "9999/9999");
    assert.equal(medRes.hud.neili, "9999/9999");
    assert.equal(medRes.hud.jingli, "9999/9999");
    assert.equal(medRes.hud.food, "—");

    // 7. Ceiling-effect Daoist attack (wulei) vs bandit_boss (240 HP)
    runCli(["go", "fly", "temple"], tmpDir);
    const daoAttack = runCli(
      [
        "fight",
        "bandit_boss",
        "--mode",
        "kill",
        "--stance",
        "normal",
        "--action",
        "dao",
        "--spell",
        "wulei",
      ],
      tmpDir
    );
    assert.equal(daoAttack.ok, true);
    assert.equal(daoAttack.data.ceiling_effect, true);
    const daoSeg = daoAttack.events.find((e) => e.type === "combat_segment");
    assert.ok(daoSeg);
    assert.equal(daoSeg.exchanges.length, 1);
    assert.equal(daoSeg.exchanges[0].hit, true);
    assert.equal(daoSeg.exchanges[0].ceiling_effect, true);
    assert.ok(
      daoSeg.exchanges[0].damage >= 500,
      `Expected true ceiling damage >= 500, got ${daoSeg.exchanges[0].damage}`
    );
    assert.equal(daoAttack.hud.food, "—");

    // 8. Ceiling-effect Flying Sword attack (yujian) vs master_lin (260 HP, spar)
    const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-shushan2-"));
    try {
      runCli(["save", "new", "s2", "--name", "楚长生", "--sect", "蜀山峨眉", "--lang", "zh"], tmpDir2);
      runCli(["go", "fly", "dojo"], tmpDir2);
      const yujianAttack = runCli(
        ["fight", "master_lin", "--mode", "spar", "--stance", "aggro", "--action", "yujian"],
        tmpDir2
      );
      assert.equal(yujianAttack.ok, true);
      assert.equal(yujianAttack.data.ceiling_effect, true);
      const yjSeg = yujianAttack.events.find((e) => e.type === "combat_segment");
      assert.ok(yjSeg);
      assert.equal(yjSeg.exchanges.length, 1);
      assert.equal(yjSeg.exchanges[0].hit, true);
      assert.equal(yjSeg.exchanges[0].ceiling_effect, true);
      assert.ok(
        yjSeg.exchanges[0].damage >= 500,
        `Expected aggro true ceiling damage >= 500, got ${yjSeg.exchanges[0].damage}`
      );
      assert.equal(yujianAttack.data.outcome, "spar_win");
    } finally {
      fs.rmSync(tmpDir2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Normal player remains unaffected and cannot use Shushan abilities", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-normal-"));
  try {
    const normal = runCli(["save", "new", "n1", "--name", "林平之", "--lang", "zh"], tmpDir);
    assert.equal(normal.ok, true);
    assert.equal(normal.hud.hp, "100/100");
    assert.equal(normal.hud.neili, "30/30");
    assert.equal(normal.hud.food, 80);

    const flyDenied = runCli(["go", "fly", "temple"], tmpDir);
    assert.equal(flyDenied.ok, false);
    assert.equal(flyDenied.error.code, "SKILL_REQUIREMENT_UNMET");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("game_master.md stays within 5120 byte limit", () => {
  const size = fs.statSync(path.join(REPO_ROOT, "game_play", "game_master.md")).size;
  assert.ok(size > 1000 && size <= 5120, `game_master.md size ${size} out of bounds`);
});

test("Shushan Sword Immortal learning/using in-game martial arts strictly follows vanilla martial arts rules", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-shushan-ma-"));
  try {
    runCli(["save", "new", "m1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);

    // 1. Out-of-combat exert recover requires tuna_force (no immortal bypass)
    const recoverDenied = runCli(["exert", "recover"], tmpDir);
    assert.equal(recoverDenied.ok, false);
    assert.equal(recoverDenied.error.code, "SKILL_REQUIREMENT_UNMET");

    // 2. In-combat perform & exert require qingyun_sword >= 15 + iron_sword / tuna_force
    runCli(["go", "fly", "dojo"], tmpDir);
    const performDenied = runCli(["fight", "master_lin", "--mode", "spar", "--action", "perform"], tmpDir);
    assert.equal(performDenied.ok, false);
    assert.equal(performDenied.error.code, "SKILL_REQUIREMENT_UNMET");

    const combatExertDenied = runCli(["fight", "master_lin", "--mode", "spar", "--action", "exert"], tmpDir);
    assert.equal(combatExertDenied.ok, false);
    assert.equal(combatExertDenied.error.code, "SKILL_REQUIREMENT_UNMET");

    // 3. Normal attack uses vanilla martial arts formulas (no ceiling_effect, normal damage scale)
    const normalAtk = runCli(["fight", "master_lin", "--mode", "spar", "--action", "attack"], tmpDir);
    assert.equal(normalAtk.ok, true);
    assert.equal(normalAtk.data.ceiling_effect, undefined);
    const seg = normalAtk.events.find((e) => e.type === "combat_segment");
    assert.ok(seg);
    const playerStrikes = seg.exchanges.filter((x) => x.actor === "player");
    assert.ok(playerStrikes.length >= 1);
    for (const st of playerStrikes) {
      assert.equal(st.ceiling_effect, undefined);
      assert.ok(st.damage < 80, `Normal martial arts strike should not use ceiling damage, got ${st.damage}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Shushan Sword Immortal: ceiling narrative feat (splitting a mountain) and unconditional flight escape", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-shushan-feat-"));
  try {
    runCli(["save", "new", "f1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);

    // 1. Splitting a mountain with bound flying sword: hard check resolves at ceiling (guaranteed CRITICAL_SUCCESS)
    const splitCheck = runCli(["check", "--skill", "yujian", "--diff", "hard"], tmpDir);
    assert.equal(splitCheck.ok, true);
    assert.equal(splitCheck.data.ceiling_effect, true);
    assert.equal(splitCheck.data.outcome, "CRITICAL_SUCCESS");

    // Persist world flag & room memory for the split mountain
    const flagRes = runCli(
      ["event-effect", "--flag", "sb_mountain_split=true", "--note", "本命道剑一剑劈开山峰"],
      tmpDir
    );
    assert.equal(flagRes.ok, true);
    const memRes = runCli(
      ["memory", "add", "--target", "road", "--pin", "楚长生以本命道剑一剑劈开山峰，断崖留痕。"],
      tmpDir
    );
    assert.equal(memRes.ok, true);

    // 2. Bypassing maze / long travel: go fly jumps directly to non-adjacent room with 0 ke elapsed
    const flyRes = runCli(["go", "fly", "temple"], tmpDir);
    assert.equal(flyRes.ok, true);
    assert.equal(flyRes.data.ke_elapsed, 0);
    assert.equal(flyRes.hud.room_name, "城郊破庙");

    // 3. In-combat sword-flight flee succeeds 100%
    runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "attack"], tmpDir);
    const fleeRes = runCli(["fight", "bandit_boss", "--action", "flee"], tmpDir);
    assert.equal(fleeRes.ok, true);
    assert.equal(fleeRes.data.outcome, "fled");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("NPC perception boundary: NPCs treat Shushan Sword Immortal as an ordinary mortal until explicitly revealed or witnessed", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-perception-"));
  try {
    runCli(["save", "new", "p1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    runCli(["go", "west"], tmpDir); // square
    const dojo = runCli(["go", "west"], tmpDir); // dojo (master_lin)
    assert.equal(dojo.ok, true);
    const linCtx = dojo.context.npcs.find((n) => n.id === "master_lin");
    assert.equal(linCtx.knows_immortal, false, "master_lin should not know player is Sword Immortal initially");

    // Talking to master_lin returns npc_knows_immortal: false + perception_note
    const talkRes = runCli(["talk", "master_lin"], tmpDir);
    assert.equal(talkRes.ok, true);
    assert.equal(talkRes.data.npc_knows_immortal, false);
    assert.ok(talkRes.data.perception_note.includes("寻常江湖凡人"));

    // Sparring with ordinary attack keeps master_lin's knows_immortal as false
    runCli(["fight", "master_lin", "--mode", "spar", "--action", "attack"], tmpDir);
    if (runCli(["status"], tmpDir).context.active_combat) {
      runCli(["fight", "master_lin", "--action", "flee"], tmpDir);
    }
    const talkAfterSpar = runCli(["talk", "master_lin"], tmpDir);
    assert.equal(talkAfterSpar.data.npc_knows_immortal, false, "Ordinary martial arts spar must NOT reveal Sword Immortal identity");

    // Player explicitly declares Sword Immortal identity -> GM calls event-effect --reveal-immortal master_lin
    const revealRes = runCli(["event-effect", "--reveal-immortal", "master_lin"], tmpDir);
    assert.equal(revealRes.ok, true);
    assert.equal(revealRes.data.applied.reveal_immortal, "master_lin");
    const linAfter = revealRes.context.npcs.find((n) => n.id === "master_lin");
    assert.equal(linAfter.knows_immortal, true);

    const talkAfterReveal = runCli(["talk", "master_lin"], tmpDir);
    assert.equal(talkAfterReveal.data.npc_knows_immortal, true);
    assert.equal(talkAfterReveal.data.perception_note, undefined);

    // Witness auto-reveal: casting Daoist magic (exert qingxin), flying sword (fight --action yujian), or go fly
    // automatically flips knows_immortal = true for NPCs present in the room.
    runCli(["go", "east"], tmpDir); // alley (granny_zhang)
    assert.equal(runCli(["talk", "granny_zhang"], tmpDir).data.npc_knows_immortal, false);
    const silentEye = runCli(["exert", "tianyan", "granny_zhang"], tmpDir);
    assert.equal(silentEye.ok, true);
    assert.equal(silentEye.data.revealed_npcs, undefined);
    assert.equal(silentEye.data.target_status.knows_immortal, false);
    assert.equal(runCli(["talk", "granny_zhang"], tmpDir).data.npc_knows_immortal, false);
    const castRes = runCli(["exert", "qingxin"], tmpDir);
    assert.equal(castRes.ok, true);
    assert.ok(castRes.data.revealed_npcs.includes("granny_zhang"));
    assert.equal(runCli(["talk", "granny_zhang"], tmpDir).data.npc_knows_immortal, true);

    runCli(["go", "fly", "road"], tmpDir); // road (postmaster, thug)
    const talkPostAfterFly = runCli(["talk", "postmaster"], tmpDir);
    assert.equal(talkPostAfterFly.data.npc_knows_immortal, true);

    runCli(["go", "west"], tmpDir); // temple (bandit_boss)
    const yujianRes = runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "yujian"], tmpDir);
    assert.equal(yujianRes.ok, true);
    assert.ok(yujianRes.data.revealed_npcs.includes("bandit_boss"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Shushan Sword Immortal: zero martial thresholds, true ceiling vs Huang Shang, DM feat permission, and save reset", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-shushan-world-"));
  try {
    runCli(["save", "new", "w1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);

    // 1. Defeat bandit_boss to unlock wider Jianghu
    runCli(["go", "fly", "temple"], tmpDir);
    const bossWin = runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "yujian"], tmpDir);
    assert.equal(bossWin.ok, true);
    assert.equal(bossWin.data.outcome, "kill_win");

    // 2. Comprehend T4 bixie_manual with exp < 300 and attrs === "—" (zero thresholds)
    runCli(["event-effect", "--branch", "xiangyang_lane_unlocked"], tmpDir);
    runCli(["go", "fly", "xiangyang_lane"], tmpDir);
    assert.equal(runCli(["take", "bixie_manual"], tmpDir).ok, true);
    const studyRes = runCli(["use", "bixie_manual"], tmpDir);
    assert.equal(studyRes.ok, true);
    assert.equal(studyRes.data.learned_skill, "bixie_sword");

    // 3. Learn T2/T3 skills from Tian Boguang with attrs === "—" and low exp
    runCli(["go", "fly", "hengyang"], tmpDir);
    const talkTian = runCli(["talk", "tian_boguang"], tmpDir);
    assert.equal(talkTian.ok, true);
    assert.ok(talkTian.data.learned_skills.includes("kuangfeng_saber"));
    assert.ok(talkTian.data.learned_skills.includes("tianxing_dodge"));

    // 4. Practice T4 bixie_sword above ordinary exp cap without NaN
    runCli(["go", "fly", "home"], tmpDir);
    const pracRes = runCli(["train", "practice", "--skill", "bixie_sword", "--shichen", "2"], tmpDir);
    assert.equal(pracRes.ok, true);
    assert.ok(pracRes.data.level > 5, `Expected Sword Immortal practice level > 5, got ${pracRes.data.level}`);
    assert.ok(Number.isFinite(pracRes.data.progress));

    const stAfter = runCli(["status"], tmpDir);
    assert.equal(stAfter.ok, true);
    assert.deepEqual(stAfter.data.attrs, { str: "—", int: "—", con: "—", dex: "—" });
    assert.ok(Number.isFinite(stAfter.data.skills.bixie_sword.next_level_cost));

    // 5. True ceiling vs Huang Shang (eff 68, 1500 HP): non-lethal wulei deals >= 500 dmg and leaves npc_busy === 2
    assert.equal(runCli(["event-effect", "--branch", "palace_unlocked"], tmpDir).ok, true);
    runCli(["go", "fly", "palace"], tmpDir);
    const vsHuang = runCli(["fight", "huang_shang", "--mode", "kill", "--action", "dao", "--spell", "wulei"], tmpDir);
    assert.equal(vsHuang.ok, true);
    assert.equal(vsHuang.data.ceiling_effect, true);
    assert.equal(vsHuang.data.npc_busy, 2);
    const hSeg = vsHuang.events.find((e) => e.type === "combat_segment");
    assert.ok(hSeg.exchanges[0].damage >= 500, `Expected vs Huang Shang ceiling dmg >= 500, got ${hSeg.exchanges[0].damage}`);
    assert.equal(runCli(["fight", "huang_shang", "--action", "flee"], tmpDir).data.outcome, "fled");

    // 6. Sword Immortal narrative feat check without --diff defaults cleanly & instructs DM permission
    const featRes = runCli(["check", "--skill", "yujian"], tmpDir);
    assert.equal(featRes.ok, true);
    assert.equal(featRes.data.outcome, "CRITICAL_SUCCESS");
    assert.equal(featRes.data.ceiling_effect, true);
    assert.equal(featRes.data.feat_permitted, true);
    assert.ok(typeof featRes.data.gm_note === "string" && featRes.data.gm_note.length > 0);

    // 7. Save reset preserves Sword Immortal identity and "—" attrs
    const resetRes = runCli(["save", "reset", "--confirm"], tmpDir);
    assert.equal(resetRes.ok, true);
    const stReset = runCli(["status"], tmpDir);
    assert.equal(stReset.data.identity.id, "shushan_sword_immortal");
    assert.deepEqual(stReset.data.attrs, { str: "—", int: "—", con: "—", dex: "—" });
    assert.equal(stReset.hud.hp, "9999/9999");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Teaching mortal martial arts to NPCs boosts affinity, records learned_skills, and raises NPC combat rating", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-teach-npc-"));
  try {
    runCli(["save", "new", "t1", "--name", "林师兄", "--lang", "zh"], tmpDir);

    // 1. Learn mortal martial arts from Instructor Lin
    runCli(["go", "west"], tmpDir); // square
    runCli(["go", "west"], tmpDir); // dojo
    assert.equal(runCli(["talk", "master_lin"], tmpDir).ok, true);

    // Reject teaching an unlearned skill
    const unlearnedRes = runCli(["talk", "master_lin", "teach", "dugu_nine_swords"], tmpDir);
    assert.equal(unlearnedRes.ok, false);
    assert.equal(unlearnedRes.error.code, "SKILL_REQUIREMENT_UNMET");

    // Reject teaching a skill the NPC already knows
    const dupRes = runCli(["talk", "master_lin", "teach", "qingyun_sword"], tmpDir);
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.error.code, "INVALID_ARGS");

    // 2. Teach Granny Zhang (who knows no martial arts) qingyun_sword
    runCli(["go", "east"], tmpDir); // alley
    const teachRes = runCli(["talk", "granny_zhang", "teach", "qingyun_sword"], tmpDir);
    assert.equal(teachRes.ok, true);
    assert.equal(teachRes.data.action, "teach");
    assert.equal(teachRes.data.skill_id, "qingyun_sword");
    assert.ok(teachRes.data.affinity_gained > 0);
    assert.ok(teachRes.data.npc_learned_skills.includes("qingyun_sword"));

    // Visible in look & talk
    const lookRes = runCli(["look", "granny_zhang"], tmpDir);
    assert.ok(lookRes.data.learned_skills.includes("qingyun_sword"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Shushan monthly alchemy: location/month guards, 3-day cost, and all 5 elixir effects", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-alchemy-"));
  try {
    // 1. Normal mortal player cannot run train alchemy
    runCli(["save", "new", "m1", "--name", "普通人", "--lang", "zh"], tmpDir);
    const mortalDenied = runCli(["train", "alchemy"], tmpDir);
    assert.equal(mortalDenied.ok, false);
    assert.equal(mortalDenied.error.code, "SKILL_REQUIREMENT_UNMET");

    // 2. Sword Immortal rejected in noisy public areas (square, road, active temple)
    runCli(["save", "new", "s1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    runCli(["go", "west"], tmpDir); // square
    const sqDenied = runCli(["train", "alchemy"], tmpDir);
    assert.equal(sqDenied.ok, false);
    assert.equal(sqDenied.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    runCli(["go", "fly", "temple"], tmpDir); // bandit_boss still alive here -> not undisturbed
    const templeDenied = runCli(["train", "alchemy"], tmpDir);
    assert.equal(templeDenied.ok, false);
    assert.equal(templeDenied.error.code, "ACTION_FORBIDDEN_IN_ROOM");

    // 3. Succeeds at home (3 days spent), grants 1 of the 5 pills; second attempt same month rejected
    runCli(["go", "fly", "home"], tmpDir);
    const alch1 = runCli(["train", "alchemy"], tmpDir);
    assert.equal(alch1.ok, true);
    assert.equal(alch1.data.mode, "alchemy");
    assert.equal(alch1.data.days_spent, 3);
    assert.ok(SHUSHAN_PILL_IDS.includes(alch1.data.pill_id));

    const bag1 = runCli(["bag"], tmpDir);
    assert.ok(bag1.data.items.some((it) => it.id === alch1.data.pill_id));

    const alchSameMonth = runCli(["train", "alchemy"], tmpDir);
    assert.equal(alchSameMonth.ok, false);
    assert.equal(alchSameMonth.error.code, "QUEST_LIMIT_REACHED");

    // 4. Next calendar month unlocks alchemy again; also test undisturbed wilderness (cleared temple)
    assert.equal(runCli(["train", "meditate", "--months", "1"], tmpDir).ok, true);
    runCli(["go", "fly", "temple"], tmpDir);
    assert.equal(runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "yujian"], tmpDir).ok, true);
    const alchWild = runCli(["train", "alchemy"], tmpDir);
    assert.equal(alchWild.ok, true);
    assert.ok(SHUSHAN_PILL_IDS.includes(alchWild.data.pill_id));

    // 5. Verify all 5 elixir consumption effects directly on player state
    const playerPath = path.join(tmpDir, ".llmd", "saves", "s1", "player.json");
    const pJson = JSON.parse(fs.readFileSync(playerPath, "utf8"));
    for (const pid of SHUSHAN_PILL_IDS) {
      pJson.inventory.push({ id: pid, qty: 1 });
    }
    pJson.stats.hp = 8000;
    pJson.stats.neili = 8000;
    fs.writeFileSync(playerPath, JSON.stringify(pJson, null, 2), "utf8");
    runCli(["save", "load", "s1"], tmpDir);

    // 5a. qianyuan_dan (+150 exp, +120 potential)
    const stBefore = runCli(["status"], tmpDir);
    const useQian = runCli(["use", "qianyuan_dan"], tmpDir);
    assert.equal(useQian.ok, true);
    assert.equal(useQian.data.exp_gained, 150);
    assert.equal(useQian.data.potential_gained, 120);
    const stAfterQian = runCli(["status"], tmpDir);
    assert.equal(stAfterQian.data.exp, stBefore.data.exp + 150);
    assert.equal(stAfterQian.data.potential, stBefore.data.potential + 120);

    // 5b. longhu_dan (+5..10 permanent max jiali cap)
    const useLonghu = runCli(["use", "longhu_dan"], tmpDir);
    assert.equal(useLonghu.ok, true);
    assert.ok(useLonghu.data.jiali_cap_gained >= 5 && useLonghu.data.jiali_cap_gained <= 10);
    const stAfterLh = runCli(["status"], tmpDir);
    assert.equal(stAfterLh.data.jiali_bonus_max, useLonghu.data.jiali_cap_gained);
    assert.equal(runCli(["jiali", String(stAfterLh.data.max_jiali)], tmpDir).ok, true);

    // 5c. qingxin_dan (clears negative sb_ flags & debuffs)
    assert.equal(runCli(["event-effect", "--flag", "sb_poisoned=true"], tmpDir).ok, true);
    const useQx = runCli(["use", "qingxin_dan"], tmpDir);
    assert.equal(useQx.ok, true);
    assert.equal(useQx.data.negative_effects_cleared, true);
    assert.ok(useQx.data.cleared_flags.includes("sb_poisoned"));
    assert.equal(useQx.context.story_state.sandbox_flags.sb_poisoned, undefined);

    // 5d. huisheng_dan (instant full HP & Neili)
    const useHs = runCli(["use", "huisheng_dan"], tmpDir);
    assert.equal(useHs.ok, true);
    assert.equal(useHs.data.full_restore, true);
    assert.equal(useHs.hud.hp, "9999/9999");
    assert.equal(useHs.hud.neili, "9999/9999");

    // 5e. hunyuan_dan on mortal save extends lifespan by +15 years past 100
    const createMortal = runCli(["save", "new", "m_life", "--name", "求寿客", "--age", "95", "--lang", "zh"], tmpDir);
    assert.equal(createMortal.ok, true);
    const mPlayerPath = path.join(tmpDir, ".llmd", "saves", "m_life", "player.json");
    const mp = JSON.parse(fs.readFileSync(mPlayerPath, "utf8"));
    mp.lifespan_max = 100;
    mp.inventory.push({ id: "hunyuan_dan", qty: 1 });
    fs.writeFileSync(mPlayerPath, JSON.stringify(mp, null, 2), "utf8");
    runCli(["save", "load", "m_life"], tmpDir);

    const useHy = runCli(["use", "hunyuan_dan"], tmpDir);
    assert.equal(useHy.ok, true);
    assert.equal(useHy.data.lifespan_gained, 15);
    assert.equal(useHy.data.new_lifespan_max, 115);

    const mSaveReloaded = {
      meta: JSON.parse(fs.readFileSync(path.join(tmpDir, ".llmd", "saves", "m_life", "meta.json"), "utf8")),
      player: JSON.parse(fs.readFileSync(mPlayerPath, "utf8")),
      world: JSON.parse(fs.readFileSync(path.join(tmpDir, ".llmd", "saves", "m_life", "world.json"), "utf8")),
      story_db: JSON.parse(fs.readFileSync(path.join(tmpDir, ".llmd", "saves", "m_life", "story_db.json"), "utf8")),
    };
    const worldData = loadWorldData();
    advanceTime(mSaveReloaded.world, mSaveReloaded.player, 7 * KE_PER_YEAR, { inCombat: false, worldData }); // age 102
    const highRollRng = { next: () => 0.99, int: (min) => min };
    const lifeRes = evaluateMortalLifespan(mSaveReloaded, { rng: highRollRng, lang: "zh" });
    assert.equal(lifeRes.died, false);
    assert.equal(lifeRes.age, 102);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Gifting Shushan elixirs grants massive affinity and lets NPCs autonomously consume or treasure & re-gift", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-gift-pill-"));
  try {
    runCli(["save", "new", "g1", "--name", "楚长生", "--sect", "蜀山峨嵋", "--lang", "zh"], tmpDir);
    runCli(["go", "fly", "temple"], tmpDir);
    runCli(["fight", "bandit_boss", "--mode", "kill", "--action", "yujian"], tmpDir);

    // Seed all 5 elixirs into player inventory for gifting tests
    const pPath = path.join(tmpDir, ".llmd", "saves", "g1", "player.json");
    const pJson = JSON.parse(fs.readFileSync(pPath, "utf8"));
    pJson.inventory.push(
      { id: "hunyuan_dan", qty: 1 },
      { id: "longhu_dan", qty: 1 },
      { id: "qianyuan_dan", qty: 1 }
    );
    fs.writeFileSync(pPath, JSON.stringify(pJson, null, 2), "utf8");
    runCli(["save", "load", "g1"], tmpDir);

    // 1. Gift hunyuan_dan to Linghu Chong who chooses to keep it as a treasure for Ren Yingying
    runCli(["go", "fly", "hengyang"], tmpDir);
    const giftKeep = runCli(["talk", "linghu_chong", "give", "hunyuan_dan", "--npc-choice", "keep"], tmpDir);
    assert.equal(giftKeep.ok, true);
    assert.equal(giftKeep.data.is_shushan_pill, true);
    assert.equal(giftKeep.data.affinity_gained, 40);
    assert.equal(giftKeep.data.npc_decision, "keep_treasure");
    assert.equal(giftKeep.data.intended_recipient, "ren_yingying");
    assert.equal(giftKeep.data.personal_treasures.length, 1);

    // 2. Linghu Chong re-gifts his treasured hunyuan_dan to Ren Yingying, who consumes it
    const regiftRes = runCli(
      ["talk", "linghu_chong", "pill", "regift", "hunyuan_dan", "ren_yingying", "--npc-choice", "consume"],
      tmpDir
    );
    assert.equal(regiftRes.ok, true);
    assert.equal(regiftRes.data.action, "npc_pill_regift");
    assert.equal(regiftRes.data.to_npc, "ren_yingying");
    assert.equal(regiftRes.data.recipient_decision, "consume");
    assert.equal(regiftRes.data.recipient_buff_result.effects.lifespan_gained, 15);
    assert.equal(regiftRes.data.recipient_buff_result.effects.hp_max_gained, 80);

    runCli(["go", "fly", "luoyang"], tmpDir);
    const eyeYing = runCli(["exert", "tianyan", "ren_yingying"], tmpDir);
    assert.equal(eyeYing.data.target_status.lifespan_bonus, 15);

    // 3. Gift longhu_dan to Master Lin who consumes it immediately (+5..10 jiali_bonus)
    runCli(["go", "fly", "dojo"], tmpDir);
    const giftConsume = runCli(["talk", "master_lin", "give", "longhu_dan", "--npc-choice", "consume"], tmpDir);
    assert.equal(giftConsume.ok, true);
    assert.equal(giftConsume.data.affinity_gained, 35);
    assert.equal(giftConsume.data.npc_decision, "consume");
    assert.ok(
      giftConsume.data.npc_buff_result.effects.jiali_bonus_gained >= 5 &&
        giftConsume.data.npc_buff_result.effects.jiali_bonus_gained <= 10
    );

    const eyeLin = runCli(["exert", "tianyan", "master_lin"], tmpDir);
    assert.equal(eyeLin.data.target_status.jiali_bonus, giftConsume.data.npc_buff_result.effects.jiali_bonus_gained);

    // 4. Fully autonomous decision (no --npc-choice flag) resolves cleanly to either consume or keep_treasure
    const giftAuto = runCli(["talk", "master_lin", "give", "qianyuan_dan"], tmpDir);
    assert.equal(giftAuto.ok, true);
    assert.ok(["consume", "keep_treasure"].includes(giftAuto.data.npc_decision));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
