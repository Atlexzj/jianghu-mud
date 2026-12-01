/**
 * Shared derived stat, martial arts tier, and progression formulas.
 */

const SKILL_TIER_BONUS = Object.freeze({
  1: 0,
  2: 3,
  3: 7,
  4: 12,
  5: 18,
});

export function getSkillTierBonus(skillTpl) {
  if (!skillTpl) return 0;
  if (typeof skillTpl.power_bonus === "number") return skillTpl.power_bonus;
  return SKILL_TIER_BONUS[skillTpl.tier ?? 1] ?? 0;
}

export function getAffinityTier(affinity = 0) {
  if (affinity <= -20) return { id: "hostile", zh: "仇敌", en: "Hostile" };
  if (affinity <= -5) return { id: "wary", zh: "戒备", en: "Wary" };
  if (affinity < 15) return { id: "neutral", zh: "萍水相逢", en: "Neutral" };
  if (affinity < 35) return { id: "friend", zh: "江湖挚友", en: "Friend" };
  if (affinity < 60) return { id: "ally", zh: "得力帮手", en: "Ally" };
  return { id: "confidant", zh: "生死之交", en: "Confidant" };
}

export function checkSkillRequirements(player, skillTpl, { innerDisciple = false, affinity = 0 } = {}) {
  if (player?.origin_tag === "shushan_sword_immortal") {
    return { met: true, missing: [], discounted: false, immortal_bypass: true };
  }
  const req = skillTpl?.requirements;
  if (!req) return { met: true, missing: [], discounted: false };
  const scale = innerDisciple ? 0.5 : affinity >= 35 ? 0.8 : 1.0;
  const intBonus = innerDisciple ? 2 : affinity >= 35 ? 1 : 0;
  const needExp = Math.floor((req.min_exp ?? 0) * scale);
  const needInt = Math.max(0, (req.min_int ?? 0) - intBonus);
  const needPot = Math.floor((req.min_potential ?? 0) * scale);

  const missing = [];
  if (needExp > (player.exp ?? 0)) {
    missing.push(`exp >= ${needExp} (have ${player.exp ?? 0})`);
  }
  if (needInt > (player.attrs?.int ?? 0)) {
    missing.push(`int >= ${needInt} (have ${player.attrs?.int ?? 0})`);
  }
  if (needPot > (player.potential ?? 0)) {
    missing.push(`potential >= ${needPot} (have ${player.potential ?? 0})`);
  }
  return { met: missing.length === 0, missing, discounted: scale < 1.0 };
}

export function calcEffectiveLevel(player, slot, worldData = null) {
  const basicId = `basic_${slot}`;
  const basicLvl = player.skills?.[basicId]?.level ?? 0;
  const specialId = player.enabled?.[slot] ?? null;
  const specialLvl = specialId ? (player.skills?.[specialId]?.level ?? 0) : 0;
  const tierBonus =
    specialId && specialLvl > 0 && worldData?.skillsById?.[specialId]
      ? getSkillTierBonus(worldData.skillsById[specialId])
      : 0;
  return Math.floor(basicLvl / 2) + specialLvl + tierBonus;
}

export function calcMaxNeiliCap(player, worldData = null) {
  if (player?.origin_tag === "shushan_sword_immortal") {
    return 9999;
  }
  return Math.max(30, calcEffectiveLevel(player, "force", worldData) * 10);
}

export function calcHpMax(con, neiliMax) {
  return 45 + con * 2 + Math.floor(neiliMax / 2);
}

export function calcJingliMax(con) {
  return 60 + con;
}

export function calcMaxSkillLevel(exp) {
  return Math.min(60, Math.floor(Math.sqrt(exp / 2)) + 5);
}

export function calcPracticeCost(targetLevel, intAttr, difficulty = 1.0) {
  const safeInt = typeof intAttr === "number" && Number.isFinite(intAttr) ? intAttr : 20;
  return Math.max(1, Math.floor((targetLevel * 10 * difficulty) / Math.max(1, safeInt)));
}
