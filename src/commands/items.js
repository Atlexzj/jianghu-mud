import {
  grantMasterLinDailySpar,
  handlePlayerDefeatedRescued,
  resolveNpcStrike,
  restoreNpcFull,
} from "../combat.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { checkSkillRequirements } from "../formulas.js";
import { addInvItem, findInvItem, hasInvItem, removeInvItem } from "../inventory.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  getShushanItemTemplate,
  isShushanImmortal,
  SHUSHAN_FLYING_SWORD_ID,
  SHUSHAN_PILLS,
} from "../shushan.js";
import { isNpcVisible } from "../secrets.js";
import { persistSave } from "../storage.js";
import { syncWorldStoryOnTimeAdvance } from "../story_db.js";
import { advanceTime } from "../time.js";

function findRoomMerchants(save, worldData) {
  const roomId = save.player.room_id;
  const merchants = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (npcState.alive && npcState.room_id === roomId) {
      const tpl = worldData.npcsById[npcId];
      if (tpl && isNpcVisible(tpl, save) && Array.isArray(tpl.merchant_items) && tpl.merchant_items.length > 0) {
        merchants.push({ npcId, npcState, tpl });
      }
    }
  }
  return merchants;
}

function getBuyPrice(tpl, merchantNpcId, merchantState) {
  let price = tpl.price;
  let discounted = false;
  if (merchantNpcId === "shopkeeper" && (merchantState?.affinity ?? 0) >= 10) {
    price = Math.max(1, Math.floor(price * 0.8));
    discounted = true;
  }
  return { price, discounted };
}

export function handleUse({ args, flags, save, worldData, config, rng, activeSlot }) {
  const itemId = args[0];
  if (!itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing item_id for 'use'.",
      "Use: use <item_id> [--refill]"
    );
  }

  const itemTpl = worldData.itemsById[itemId] ?? getShushanItemTemplate(itemId);
  const combatUsable =
    itemId === "jinchuang_yao" ||
    itemId === "heiyu_duanxu" ||
    Boolean(itemTpl?.usable_in_combat);
  const inCombat = Boolean(save.world.active_combat);
  if (inCombat && (!combatUsable || flags.refill)) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      `Cannot use '${itemId}' during combat.`,
      "Only healing medicines/elixirs marked usable in combat are allowed during combat."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  const immortal = isShushanImmortal(player);
  const room = worldData.roomsById[player.room_id];
  const invItem = findInvItem(player, itemId);

  if (flags.refill) {
    if (itemId !== "water_flask") {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Only water_flask supports --refill.",
        "Use: use water_flask --refill"
      );
    }
    if (!invItem) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, "You do not have a water_flask.");
    }
    if (!room.can_refill) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "There is no clean water source to refill here.",
        "Refill at Yuelai Inn (inn) or East Village Well (well)."
      );
    }
    invItem.charges = 3;
    const events = [];
    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
    const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
    player.turn_count = (player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, storySync.changed ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]);
    const refillData = {
      used: itemId,
      action: "refill",
      charges: 3,
      ...(storySync.progressed.length > 0 ? { world_events: storySync.progressed } : {}),
    };
    const hasFetchQuest = (save.world.quests?.active || []).some((q) => q.id === "fetch_water");
    if (player.room_id === "well" && hasFetchQuest && !hasInvItem(player, "water_bucket")) {
      refillData.quest_reminder =
        "Active quest 'fetch_water' requires drawing well water separately with: take water_bucket";
    }
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      events,
      data: refillData,
      gmHint: maybeGmHint(player, config, { lang }),
    });
  }

  if (!invItem) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Item '${itemId}' is not in your bag.`,
      "Run: bag"
    );
  }

  const events = [];
  let data = { used: itemId };

  if (itemId === "bixie_manual") {
    const bixieTpl = worldData.skillsById.bixie_sword;
    const reqRes = checkSkillRequirements(player, bixieTpl);
    if (!reqRes.met) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `Requirements unmet to comprehend Bixie Swordplay: ${reqRes.missing.join(", ")}.`,
        "Gain more experience, comprehension (int), or potential first."
      );
    }
    if (!player.skills.bixie_sword) {
      player.skills.bixie_sword = { level: 1, progress: 0 };
    }
    data = { used: itemId, action: "comprehend", learned_skill: "bixie_sword", tier: bixieTpl?.tier ?? 4 };
  } else if (itemTpl?.type === "weapon" || itemId === SHUSHAN_FLYING_SWORD_ID) {
    player.equipped_weapon = itemId;
    data = {
      used: itemId,
      action: "equip",
      equipped_weapon: itemId,
      weapon_type: itemTpl?.weapon_type ?? "sword",
      tier: itemTpl?.tier ?? 1,
      atk: itemTpl?.atk ?? 0,
    };
  } else if (itemId === "jinchuang_yao" || itemId === "heiyu_duanxu") {
    const healAmt = itemId === "heiyu_duanxu" ? 160 : 60;
    removeInvItem(player, itemId, 1);
    const beforeHp = player.stats.hp;
    player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + healAmt);
    data = { used: itemId, action: "heal", hp_gained: player.stats.hp - beforeHp };
  } else if (itemId === "ration") {
    removeInvItem(player, "ration", 1);
    if (immortal) {
      data = {
        used: itemId,
        action: "eat",
        culinary_only: true,
        food_gained: 0,
        jingli_gained: 0,
        note:
          lang === "en"
            ? "Hunger mechanics do not apply to a Shushan Sword Immortal; enjoyed purely for culinary pleasure."
            : "饱食设定对剑仙不起效果，此番进食仅为品味人间美食。",
      };
    } else {
      const beforeFood = player.stats.food;
      const beforeJingli = player.stats.jingli;
      player.stats.food = Math.min(100, player.stats.food + 40);
      player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + 20);
      data = {
        used: itemId,
        action: "eat",
        food_gained: player.stats.food - beforeFood,
        jingli_gained: player.stats.jingli - beforeJingli,
      };
    }
  } else if (itemId === "water_flask") {
    if ((invItem.charges ?? 0) <= 0) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "Your water flask is empty.",
        "Refill at Yuelai Inn (inn) or East Village Well (well) using: use water_flask --refill"
      );
    }
    invItem.charges -= 1;
    if (immortal) {
      data = {
        used: itemId,
        action: "drink",
        charges_left: invItem.charges,
        culinary_only: true,
        jingli_gained: 0,
        food_gained: 0,
        note:
          lang === "en"
            ? "Hunger and thirst do not apply to a Shushan Sword Immortal; sipped purely for enjoyment."
            : "饱食设定对剑仙不起效果，此番饮水仅为品茗怡情。",
      };
    } else {
      const beforeJingli = player.stats.jingli;
      const beforeFood = player.stats.food;
      player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + 5);
      if (player.stats.food < 21) {
        player.stats.food = Math.min(21, player.stats.food + 7);
      }
      data = {
        used: itemId,
        action: "drink",
        charges_left: invItem.charges,
        jingli_gained: player.stats.jingli - beforeJingli,
        food_gained: player.stats.food - beforeFood,
      };
    }
  } else if (SHUSHAN_PILLS[itemId]) {
    removeInvItem(player, itemId, 1);
    if (itemId === "qianyuan_dan") {
      player.exp += 150;
      player.potential += 120;
      data = {
        used: itemId,
        action: "consume_elixir",
        exp_gained: 150,
        potential_gained: 120,
      };
    } else if (itemId === "longhu_dan") {
      const jialiGain = rng ? rng.int(5, 10, "longhu_jiali_bonus") : 7;
      player.jiali_bonus_max = (player.jiali_bonus_max ?? 0) + jialiGain;
      data = {
        used: itemId,
        action: "consume_elixir",
        jiali_cap_gained: jialiGain,
        total_jiali_bonus_max: player.jiali_bonus_max,
      };
    } else if (itemId === "qingxin_dan") {
      player.debuffs = [];
      if (save.world.active_combat) {
        save.world.active_combat.player_busy = 0;
      }
      const clearedFlags = [];
      for (const k of Object.keys(save.world.flags || {})) {
        if (/^sb_.*(poison|debuff|qi_deviation|curse|injured)/i.test(k)) {
          delete save.world.flags[k];
          clearedFlags.push(k);
        }
      }
      const beforeHp = player.stats.hp;
      const beforeNl = player.stats.neili;
      player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + 30);
      player.stats.neili = Math.min(player.stats.neili_max, player.stats.neili + 30);
      data = {
        used: itemId,
        action: "consume_elixir",
        negative_effects_cleared: true,
        cleared_flags: clearedFlags,
        hp_gained: player.stats.hp - beforeHp,
        neili_gained: player.stats.neili - beforeNl,
      };
    } else if (itemId === "hunyuan_dan") {
      if (immortal) {
        player.stats.hp = player.stats.hp_max;
        player.stats.neili = player.stats.neili_max;
        player.stats.jingli = player.stats.jingli_max;
        player.exp += 50;
        player.potential += 50;
        data = {
          used: itemId,
          action: "consume_elixir",
          ageless_immortal: true,
          lifespan_gained: 0,
          exp_gained: 50,
          potential_gained: 50,
        };
      } else {
        player.lifespan_bonus = (player.lifespan_bonus ?? 0) + 15;
        player.lifespan_max = (player.lifespan_max ?? 85) + 15;
        data = {
          used: itemId,
          action: "consume_elixir",
          lifespan_gained: 15,
          new_lifespan_max: player.lifespan_max,
        };
      }
    } else if (itemId === "huisheng_dan") {
      const hpGain = player.stats.hp_max - player.stats.hp;
      const nlGain = player.stats.neili_max - player.stats.neili;
      player.stats.hp = player.stats.hp_max;
      player.stats.neili = player.stats.neili_max;
      data = {
        used: itemId,
        action: "consume_elixir",
        full_restore: true,
        hp_gained: hpGain,
        neili_gained: nlGain,
      };
    }
  } else if (itemTpl?.type === "consumable" && itemTpl?.effects) {
    removeInvItem(player, itemId, 1);
    const eff = itemTpl.effects;
    const hasCombatStat = (eff.hp ?? 0) > 0 || (eff.neili ?? 0) > 0;
    if (immortal && !hasCombatStat) {
      data = {
        used: itemId,
        action: "consume",
        culinary_only: true,
        food_gained: 0,
        jingli_gained: 0,
        note:
          lang === "en"
            ? "Hunger mechanics do not apply to a Shushan Sword Immortal; enjoyed purely for culinary pleasure."
            : "饱食设定对剑仙不起效果，此番品饮仅为享人间佳酿名茗。",
      };
    } else {
      const beforeHp = player.stats.hp;
      const beforeNl = player.stats.neili;
      const beforeJl = player.stats.jingli;
      const beforeFood = player.stats.food;
      if (eff.hp) player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + eff.hp);
      if (eff.neili) player.stats.neili = Math.min(player.stats.neili_max, player.stats.neili + eff.neili);
      if (eff.jingli) player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + eff.jingli);
      if (eff.food && !immortal) player.stats.food = Math.min(100, player.stats.food + eff.food);
      data = {
        used: itemId,
        action: hasCombatStat ? "heal" : "consume",
        hp_gained: player.stats.hp - beforeHp,
        neili_gained: player.stats.neili - beforeNl,
        jingli_gained: player.stats.jingli - beforeJl,
        food_gained: immortal ? 0 : player.stats.food - beforeFood,
      };
    }
  } else {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Item '${itemId}' cannot be used directly with 'use'.`,
      "Usable items: weapons, medicines/elixirs, wine/tea, ration, water_flask, or manuals."
    );
  }

  // In-combat healing counterattack / busy negation
  if (inCombat && combatUsable) {
    const combat = save.world.active_combat;
    const npcState = save.world.npcs[combat.npc_id];
    const npcTpl = worldData.npcsById[combat.npc_id];
    if (combat.npc_busy > 0) {
      combat.npc_busy -= 1;
      events.push({
        type: EVENT_TYPES.COMBAT_HEAL_COUNTER,
        countered: false,
        busy_consumed: true,
        npc_busy_left: combat.npc_busy,
        detail: "Enemy was off-balance; you healed safely while their opening closed.",
      });
    } else {
      const counter = resolveNpcStrike({
        player,
        npcState,
        npcTpl,
        activeCombat: combat,
        stance: "normal",
        rng,
      });
      events.push({
        type: EVENT_TYPES.COMBAT_HEAL_COUNTER,
        countered: true,
        strike: counter,
        detail: counter.hit
          ? `Enemy seized the opening and struck for ${counter.damage} damage.`
          : "Enemy lunged at the opening, but missed.",
      });
      if (!immortal && combat.mode === "kill" && player.stats.hp <= 0) {
        const rescueEvents = handlePlayerDefeatedRescued({
          save,
          npcState,
          npcTpl,
          worldData,
          config,
        });
        events.push(...rescueEvents);
      } else if (
        !immortal &&
        combat.mode === "spar" &&
        player.stats.hp <= Math.floor(player.stats.hp_max * 0.1)
      ) {
        save.world.active_combat = null;
        restoreNpcFull(npcState, npcTpl);
        const sparRewards = grantMasterLinDailySpar(save, npcState, npcTpl);
        events.push({
          type: EVENT_TYPES.COMBAT_SPAR_END,
          winner: npcTpl.id,
          rewards: sparRewards,
          detail: "You conceded the spar after taking a heavy blow.",
        });
      }
    }
  } else if (!inCombat) {
    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
  }
  let storyChanged = false;
  if (!inCombat) {
    const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
    storyChanged = storySync.changed;
    if (storySync.progressed.length > 0) {
      data.world_events = storySync.progressed;
    }
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(
    activeSlot,
    save,
    storyChanged ? ["meta", "player", "world", "memories", "story_db"] : ["meta", "player", "world", "memories"]
  );

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleTake({ args, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot pick up items while in combat.",
      "Finish or flee combat first."
    );
  }

  const itemId = args[0];
  if (!itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing item_id for 'take'.",
      "Use: take <item_id>"
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  const immortal = isShushanImmortal(player);
  const events = [];

  if (itemId === "water_bucket") {
    if (player.room_id !== "well") {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        "There is no well here to draw water.",
        "Go to East Village Well (well) to run: take water_bucket"
      );
    }
    const hasFetchQuest = (save.world.quests?.active || []).some((q) => q.id === "fetch_water");
    if (!hasFetchQuest || hasInvItem(player, "water_bucket")) {
      throw new SoftError(
        ERROR_CODES.QUEST_NOT_ACTIVE,
        "You do not have an active water-fetching task (or already carry a bucket).",
        "Accept the quest from Xiao'er at Yuelai Inn: talk xiaoer quest"
      );
    }
    if ((!immortal && player.stats.food < 15) || player.stats.jingli < 10) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "Drawing well water requires at least 15 Food and 10 Jingli.",
        "Eat rations, drink water, or rest before drawing water."
      );
    }
    if (!immortal) {
      player.stats.food -= 15;
    }
    player.stats.jingli -= 10;
    addInvItem(player, "water_bucket", 1, { undroppable: true });
    const timeRes = advanceTime(save.world, player, 2, { inCombat: false, worldData });
    events.push(...timeRes.events);
  } else {
    const roomGround = save.world.ground_items?.[player.room_id] || [];
    const idx = roomGround.indexOf(itemId);
    if (idx === -1) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Item '${itemId}' is not on the ground here.`,
        "Run: look"
      );
    }
    roomGround.splice(idx, 1);
    const tpl = worldData.itemsById[itemId];
    addInvItem(player, itemId, 1, tpl?.undroppable ? { undroppable: true } : {});
    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
  }

  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, storySync.changed ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data: {
      taken: itemId,
      ...(storySync.progressed.length > 0 ? { world_events: storySync.progressed } : {}),
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleTrade({ args, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot trade while in combat.",
      "Finish or flee combat first."
    );
  }

  const merchants = findRoomMerchants(save, worldData);
  if (merchants.length === 0) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      "There is no merchant in this room.",
      "Visit merchants in Qingshui Town or Jianghu towns/sects (inn, pharmacy, dojo, road, fuzhou, hengyang, huashan, siguo_cliff, luoyang, shaolin, meizhuang, heimuya)."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const sub = args[0] || "list";
  const player = save.player;

  if (sub === "list") {
    const catalog = [];
    for (const m of merchants) {
      for (const itemId of m.tpl.merchant_items) {
        const tpl = worldData.itemsById[itemId];
        if (!tpl) continue;
        const { price, discounted } = getBuyPrice(tpl, m.npcId, m.npcState);
        catalog.push({
          id: itemId,
          name: tpl.name[lang] ?? tpl.name.zh,
          type: tpl.type,
          tier: tpl.tier ?? null,
          weapon_type: tpl.weapon_type ?? null,
          atk: tpl.atk ?? null,
          buy_price: price,
          sell_price: tpl.sell_price,
          discounted,
          seller_npc: m.npcId,
          seller_name: m.tpl.name[lang] ?? m.tpl.name.zh,
          desc: tpl.desc[lang] ?? tpl.desc.zh,
        });
      }
    }
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        merchant_id: merchants[0].npcId,
        merchant_name: merchants[0].tpl.name[lang] ?? merchants[0].tpl.name.zh,
        merchants: merchants.map((m) => ({
          id: m.npcId,
          name: m.tpl.name[lang] ?? m.tpl.name.zh,
        })),
        catalog,
      },
    });
  }

  if (sub !== "buy" && sub !== "sell") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid trade action '${sub}'.`,
      "Use: trade <list|buy|sell> [item_id] [qty]"
    );
  }

  const itemId = args[1];
  if (!itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Missing item_id for 'trade ${sub}'.`,
      `Use: trade ${sub} <item_id> [qty]`
    );
  }

  const qty = args[2] !== undefined ? Number(args[2]) : 1;
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid quantity '${args[2]}'.`,
      "Quantity must be a positive integer."
    );
  }

  const events = [];
  let data;

  if (sub === "buy") {
    const seller = merchants.find((m) => m.tpl.merchant_items.includes(itemId));
    if (!seller) {
      const names = merchants.map((m) => m.npcId).join(", ");
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `No merchant here (${names}) sells '${itemId}'.`,
        "Run: trade list"
      );
    }
    const tpl = worldData.itemsById[itemId];
    const { price, discounted } = getBuyPrice(tpl, seller.npcId, seller.npcState);
    const totalCost = price * qty;
    if (player.silver < totalCost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Insufficient silver: need ${totalCost}, have ${player.silver}.`,
        "Earn silver from quests or combat."
      );
    }
    player.silver -= totalCost;
    addInvItem(player, itemId, qty);
    if (discounted) {
      events.push({
        type: EVENT_TYPES.AFFINITY_PERK,
        detail: "Apothecary Keeper gave you the 20% regular-customer discount.",
        npc_id: seller.npcId,
      });
    }
    data = {
      action: "buy",
      item_id: itemId,
      qty,
      unit_price: price,
      total_cost: totalCost,
      seller_npc: seller.npcId,
    };
  } else {
    const invItem = findInvItem(player, itemId);
    if (!invItem) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `You do not have '${itemId}' in your bag.`,
        "Run: bag"
      );
    }
    const tpl = worldData.itemsById[itemId] ?? getShushanItemTemplate(itemId);
    if (tpl?.undroppable || invItem.undroppable || tpl?.is_quest_item || tpl?.sell_price === null) {
      throw new SoftError(
        ERROR_CODES.ITEM_UNDROPPABLE,
        `Item '${itemId}' cannot be sold or dropped.`,
        "Keep this item in your bag."
      );
    }
    if (invItem.qty < qty) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `You only have ${invItem.qty} of '${itemId}'.`
      );
    }
    const totalGain = tpl.sell_price * qty;
    removeInvItem(player, itemId, qty);
    if (player.equipped_weapon === itemId && !hasInvItem(player, itemId)) {
      player.equipped_weapon = null;
    }
    player.silver += totalGain;
    data = { action: "sell", item_id: itemId, qty, unit_price: tpl.sell_price, total_gain: totalGain };
  }

  const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);
  const storySync = syncWorldStoryOnTimeAdvance(save, { rng, lang });
  if (storySync.progressed.length > 0) {
    data.world_events = storySync.progressed;
  }
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, storySync.changed ? ["meta", "player", "world", "story_db"] : ["meta", "player", "world"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
