import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { addInvItem } from "../inventory.js";
import { withDynamicWorldData } from "../data.js";
import { closeTempScene, createTempScene, ensureTempScenes, enterTempScene } from "../scenes.js";
import { clearActiveEncounter, D21_ENCOUNTER_TABLE, rollD21Encounter } from "../encounter_d21.js";
import {
  abandonBoardTask,
  acceptBoardTask,
  completeBoardTask,
  ensureBoardState,
  generateBoardTasksForRoom,
  getBoardCycleInfo,
} from "../boards.js";
import { persistSave } from "../storage.js";
import {
  addStoryClue,
  advanceStoryNode,
  AUTONOMOUS_TRAJECTORIES,
  createDynamicQuest,
  createNarrativeItem,
  ensureStoryDb,
  finalizeWorldEnding,
  getWorldPhaseInfo,
  recordStoryChoice,
  resolveDynamicQuest,
  WORLD_ENDINGS,
} from "../story_db.js";

function parseTags(raw) {
  if (!raw) return [];
  return String(raw)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

export function handleStory({ args, flags, save, worldData, config, rng, activeSlot }) {
  const sub = args[0] || "query";
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const db = ensureStoryDb(save);

  if (sub === "query") {
    const nodeFilter = flags.node ? String(flags.node).trim() : null;
    const statusFilter = flags.status ? String(flags.status).trim() : null;
    const tagFilter = flags.tag ? String(flags.tag).trim() : null;
    const npcFilter = flags.npc ? String(flags.npc).trim() : null;

    let nodes = Object.values(db.nodes);
    if (nodeFilter) {
      nodes = nodes.filter((n) => n.id === nodeFilter);
    }
    if (statusFilter && statusFilter !== "all") {
      nodes = nodes.filter((n) => n.status === statusFilter);
    }

    let choices = db.choices;
    if (nodeFilter) {
      choices = choices.filter((c) => c.node_id === nodeFilter || (c.impact_nodes || []).includes(nodeFilter));
    }
    if (tagFilter) {
      choices = choices.filter((c) => (c.tags || []).includes(tagFilter));
    }

    let rumors = db.rumors;
    if (nodeFilter) {
      rumors = rumors.filter((r) => r.node_id === nodeFilter);
    }

    let npcProfile = null;
    if (npcFilter) {
      const tpl = worldData.npcsById?.[npcFilter];
      const st = save.world.npcs?.[npcFilter];
      if (!tpl) {
        throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown NPC '${npcFilter}'.`);
      }
      npcProfile = {
        id: tpl.id,
        name: tpl.name[lang] ?? tpl.name.zh,
        room_id: st?.room_id ?? tpl.room_id,
        alive: st?.alive ?? true,
        affinity: st?.affinity ?? 0,
        voice: tpl.voice?.[lang] ?? tpl.voice?.zh ?? "",
        persona: tpl.persona ?? null,
      };
    }

    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        action: "query",
        game_ended: Boolean(save.world?.flags?.game_ended),
        ...getWorldPhaseInfo(save, lang),
        world_trajectory: db.world_trajectory ?? null,
        world_ending: db.world_ending ?? null,
        autonomous_chronicle: db.autonomous_chronicle || [],
        nodes: nodes.map((n) => ({
          id: n.id,
          name: n.name[lang] ?? n.name.zh,
          region: n.region,
          status: n.status,
          current_outcome: n.current_outcome,
          possible_outcomes: n.possible_outcomes,
          edges: n.edges,
          rumor: n.rumor,
          updated_at: n.updated_at,
        })),
        choices: choices.slice(-20),
        rumors,
        clues: nodeFilter ? db.clues.filter((c) => c.node_id === nodeFilter) : db.clues.slice(-20),
        custom_items: Object.values(db.custom_items || {}),
        dynamic_quests: nodeFilter
          ? db.dynamic_quests.filter((q) => q.node_id === nodeFilter)
          : db.dynamic_quests,
        ...(npcProfile ? { npc_profile: npcProfile } : {}),
      },
    });
  }

  if (sub === "advance") {
    const nodeId = flags.node ? String(flags.node).trim() : args[1];
    if (!nodeId || !db.nodes[nodeId]) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Invalid or missing story node '${nodeId ?? ""}'.`,
        `Valid nodes: ${Object.keys(db.nodes).join(", ")}`
      );
    }
    const status = flags.status ? String(flags.status).trim() : undefined;
    if (status && !["dormant", "brewing", "resolved"].includes(status)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid status '${status}'.`,
        "Use: dormant | brewing | resolved"
      );
    }
    const outcome = flags.outcome ? String(flags.outcome).trim() : undefined;
    const rumor = flags.rumor ? String(flags.rumor).trim() : undefined;
    const summary = flags.summary ? String(flags.summary).trim() : (flags._stdinText ? String(flags._stdinText).trim() : undefined);
    const tags = parseTags(flags.tags);

    const res = advanceStoryNode(
      save,
      { nodeId, status, outcome, rumor, summary, tags },
      lang
    );
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "world", "story_db"]);

    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        action: "advance",
        ...res,
      },
      gmHint: maybeGmHint(save.player, config, { lang }),
    });
  }

  if (sub === "record") {
    const summary = flags.summary
      ? String(flags.summary).trim()
      : (flags._stdinText ? String(flags._stdinText).trim() : args.slice(1).join(" ").trim());
    if (!summary) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --summary text for 'story record'.",
        "Use: story record --summary \"<player choice>\" [--node <id>] [--tags \"a,b\"] [--rumor \"<text>\"]"
      );
    }
    const nodeId = flags.node ? String(flags.node).trim() : null;
    if (nodeId && !db.nodes[nodeId]) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Unknown story node '${nodeId}'.`,
        `Valid nodes: ${Object.keys(db.nodes).join(", ")}`
      );
    }
    const tags = parseTags(flags.tags);
    const rumor = flags.rumor ? String(flags.rumor).trim() : null;
    const res = recordStoryChoice(save, { nodeId, summary, tags, rumor }, lang);
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "story_db"]);

    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        action: "record",
        ...res,
      },
      gmHint: maybeGmHint(save.player, config, { lang }),
    });
  }

  if (sub === "clue") {
    const title = flags.title ? String(flags.title).trim() : args[1];
    const detail = flags.detail
      ? String(flags.detail).trim()
      : (flags._stdinText ? String(flags._stdinText).trim() : args.slice(2).join(" ").trim());
    if (!title || !detail) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --title or --detail for 'story clue'.",
        'Use: story clue --title "<title>" --detail "<detail>" [--node <id>] [--tags "a,b"]'
      );
    }
    const nodeId = flags.node ? String(flags.node).trim() : null;
    if (nodeId && !db.nodes[nodeId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown story node '${nodeId}'.`);
    }
    const clue = addStoryClue(save, { title, detail, nodeId, tags: parseTags(flags.tags) }, lang);
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "story_db"]);
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: { action: "clue", clue },
      gmHint: maybeGmHint(save.player, config, { lang }),
    });
  }

  if (sub === "item") {
    const name = flags.name ? String(flags.name).trim() : null;
    const desc = flags.desc
      ? String(flags.desc).trim()
      : (flags._stdinText ? String(flags._stdinText).trim() : null);
    if (!name || !desc) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --name or --desc for 'story item'.",
        'Use: story item --name "<name>" --desc "<desc>" [--id <slug>] [--room <room_id>] [--node <id>]'
      );
    }
    const nodeId = flags.node ? String(flags.node).trim() : null;
    if (nodeId && !db.nodes[nodeId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown story node '${nodeId}'.`);
    }
    const roomId = flags.room ? String(flags.room).trim() : null;
    if (roomId && !worldData.roomsById?.[roomId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown room '${roomId}'.`);
    }
    const tpl = createNarrativeItem(save, { rawId: flags.id, name, desc, nodeId }, lang);
    let placement = "bag";
    if (roomId) {
      if (!Array.isArray(save.world.ground_items[roomId])) save.world.ground_items[roomId] = [];
      save.world.ground_items[roomId].push(tpl.id);
      placement = `room:${roomId}`;
    } else {
      addInvItem(save.player, tpl.id, 1);
    }
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "world", "story_db"]);
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: { action: "item", item: tpl, placement },
      gmHint: maybeGmHint(save.player, config, { lang }),
    });
  }

  if (sub === "quest") {
    if (flags.complete || flags.fail) {
      const targetId = String(flags.complete || flags.fail).trim();
      const targetStatus = flags.complete ? "completed" : "failed";
      const existing = db.dynamic_quests.find((q) => q.id === targetId);
      if (!existing) {
        throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown dynamic quest '${targetId}'.`);
      }
      if (existing.status !== "active") {
        throw new SoftError(ERROR_CODES.QUEST_NOT_ACTIVE, `Dynamic quest '${targetId}' is already '${existing.status}'.`);
      }
      const note = flags.note ? String(flags.note).trim() : null;
      const resolved = resolveDynamicQuest(save, { questId: targetId, status: targetStatus, note }, lang);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world", "story_db"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: { action: "quest_resolve", quest: resolved },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    const giverNpcId = flags.giver ? String(flags.giver).trim() : null;
    const title = flags.title ? String(flags.title).trim() : null;
    const desc = flags.desc
      ? String(flags.desc).trim()
      : (flags._stdinText ? String(flags._stdinText).trim() : null);
    if (!giverNpcId || !title || !desc) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --giver, --title, or --desc for 'story quest'.",
        'Use: story quest --giver <npc_id> --title "<title>" --desc "<desc>" [--node <id>] [--silver <0-80>] [--affinity <0-25>]'
      );
    }
    if (!save.world.npcs?.[giverNpcId]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown giver NPC '${giverNpcId}'.`);
    }
    const giverTpl = worldData.npcsById?.[giverNpcId];
    const questTier = giverTpl?.rumor_scope ?? "local_only";
    const TIER_CAPS = {
      local_only: { maxSilver: 10, maxAffinity: 10, allowSkill: false, allowStoryNode: false },
      jianghu_rumor: { maxSilver: 50, maxAffinity: 20, allowSkill: true, allowStoryNode: true },
      insider_secret: { maxSilver: 100, maxAffinity: 25, allowSkill: true, allowStoryNode: true },
    };
    const tierCap = TIER_CAPS[questTier] || TIER_CAPS.local_only;

    const nodeId = flags.node ? String(flags.node).trim() : null;
    if (nodeId) {
      if (!db.nodes[nodeId]) {
        throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown story node '${nodeId}'.`);
      }
      if (!tierCap.allowStoryNode) {
        throw new SoftError(
          ERROR_CODES.SANDBOX_CAP_EXCEEDED,
          `NPC '${giverNpcId}' (${questTier}) is an ordinary townsperson and cannot issue major Jianghu story-node quests.`
        );
      }
    }

    const rewardSilver = flags.silver !== undefined ? Number(flags.silver) : 0;
    const rewardAffinity = flags.affinity !== undefined ? Number(flags.affinity) : 5;
    if (!Number.isInteger(rewardSilver) || rewardSilver < 0 || rewardSilver > tierCap.maxSilver) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `NPC '${giverNpcId}' (${questTier}) dynamic quest --silver must be 0..${tierCap.maxSilver}.`
      );
    }
    if (!Number.isInteger(rewardAffinity) || rewardAffinity < 0 || rewardAffinity > tierCap.maxAffinity) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `NPC '${giverNpcId}' (${questTier}) dynamic quest --affinity must be 0..${tierCap.maxAffinity}.`
      );
    }

    const rewardSkill = flags.skill ? String(flags.skill).trim() : null;
    if (rewardSkill) {
      const ownSkills = Array.isArray(giverTpl?.teaches_skills) ? giverTpl.teaches_skills : (Array.isArray(giverTpl?.teaches) ? giverTpl.teaches : []);
      if (!tierCap.allowSkill || !ownSkills.includes(rewardSkill)) {
        throw new SoftError(
          ERROR_CODES.SANDBOX_CAP_EXCEEDED,
          `NPC '${giverNpcId}' (${questTier}) cannot grant skill '${rewardSkill}'. Allowed own skills: ${ownSkills.length ? ownSkills.join(", ") : "(none)"}.`
        );
      }
    }

    const quest = createDynamicQuest(
      save,
      { giverNpcId, title, desc, nodeId, rewardSilver, rewardAffinity, rewardSkill, questTier },
      lang
    );
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "story_db"]);
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: { action: "quest_create", quest },
      gmHint: maybeGmHint(save.player, config, { lang }),
    });
  }

  if (sub === "ending") {
    if (flags.trajectory !== undefined) {
      const traj = String(flags.trajectory).trim();
      if (!AUTONOMOUS_TRAJECTORIES.includes(traj)) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          `Invalid world trajectory '${traj}'.`,
          `Allowed trajectories: ${AUTONOMOUS_TRAJECTORIES.join(", ")}`
        );
      }
      db.world_trajectory = traj;
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "story_db"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: { action: "ending_trajectory", world_trajectory: traj },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    const endingId = args[1] ? String(args[1]).trim() : null;
    if (!endingId) {
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: {
          action: "ending_info",
          game_ended: Boolean(save.world?.flags?.game_ended),
          world_trajectory: db.world_trajectory ?? null,
          world_ending: db.world_ending ?? null,
          available_endings: Object.keys(WORLD_ENDINGS),
        },
      });
    }

    if (!WORLD_ENDINGS[endingId]) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Unknown world ending '${endingId}'.`,
        `Available endings: ${Object.keys(WORLD_ENDINGS).join(", ")}`
      );
    }
    const fl = save.world?.flags || {};
    const elapsedDays = Math.floor((save.world?.time?.total_ke ?? 0) / 96);
    const endgameReady =
      Boolean(fl.game_ended) ||
      Boolean(fl.dongfang_defeated) ||
      Boolean(fl.huang_shang_emerged) ||
      Boolean(fl.huang_shang_defeated) ||
      elapsedDays >= 3600;
    if (!endgameReady && !flags.force) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        `Cannot prematurely terminate the campaign with ending '${endingId}' before reaching the endgame arc (Day ${elapsedDays}, Dongfang Bubai / Huang Shang unresolved).`,
        "Stay anchored to the Xiaoao Jianghu 10-act arc and Huang Shang finale, or pass --force only for an explicit GM override."
      );
    }
    const customSummary = flags.summary
      ? String(flags.summary).trim()
      : flags._stdinText
        ? String(flags._stdinText).trim()
        : null;
    const ending = finalizeWorldEnding(save, { endingId, customSummary, lang });
    save.player.turn_count = (save.player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "world", "story_db"]);
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      events: [
        {
          type: EVENT_TYPES.DEMO_CLEARED,
          world_ending: true,
          ending_id: ending.id,
          ending_name: ending.name,
          detail: ending.summary,
        },
      ],
      data: {
        action: "ending_triggered",
        game_ended: true,
        world_ending: ending,
      },
      gmHint: maybeGmHint(save.player, config, { force: true, lang, ended: true }),
    });
  }

  if (sub === "scene") {
    const action = (args[1] || "list").trim().toLowerCase();
    if (action === "list") {
      const scenes = Object.values(ensureTempScenes(save)).filter((s) => s && s.active);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: {
          action: "scene_list",
          active_scenes: scenes.map((s) => ({
            id: s.id,
            name: s.name[lang] ?? s.name.zh,
            anchor_room_id: s.anchor_room_id,
            entry_room_id: s.entry_room_id,
            room_count: s.rooms.length,
            rooms: s.rooms.map((r) => ({ id: r.id, name: r.name[lang] ?? r.name.zh, exits: r.exits })),
          })),
        },
      });
    }

    if (action === "create") {
      const rawRoomsJson = flags.rooms ?? (flags.stdin ? flags._stdinText : null);
      let roomsSpec = null;
      if (rawRoomsJson) {
        try {
          roomsSpec = JSON.parse(String(rawRoomsJson));
        } catch (err) {
          throw new SoftError(
            ERROR_CODES.INVALID_ARGS,
            `Invalid JSON for --rooms: ${err.message}`,
            'Pass a JSON array of room specs: [{"id":"gate","name":"山门","exits":{"south":"hall"}}]'
          );
        }
      }
      const scene = createTempScene(save, worldData, {
        rawId: flags.id || args[2],
        name: flags.name,
        desc: flags.desc,
        anchorRoomId: flags.anchor,
        roomsSpec,
        lang,
      });
      if (flags.enter) {
        enterTempScene(save, scene.id);
      }
      const nextWorldData = withDynamicWorldData(worldData, save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, nextWorldData),
        context: buildContext(save, nextWorldData),
        data: {
          action: "scene_create",
          scene: {
            id: scene.id,
            name: scene.name[lang] ?? scene.name.zh,
            anchor_room_id: scene.anchor_room_id,
            entry_room_id: scene.entry_room_id,
            entered: Boolean(flags.enter),
            rooms: scene.rooms.map((r) => ({ id: r.id, name: r.name[lang] ?? r.name.zh, exits: r.exits })),
          },
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    if (action === "enter") {
      const sceneId = String(args[2] || flags.id || "").trim();
      const scene = enterTempScene(save, sceneId);
      const nextWorldData = withDynamicWorldData(worldData, save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, nextWorldData),
        context: buildContext(save, nextWorldData),
        data: {
          action: "scene_enter",
          scene_id: scene.id,
          entry_room_id: scene.entry_room_id,
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    if (action === "close") {
      const sceneId = String(args[2] || flags.id || "").trim();
      const res = closeTempScene(save, worldData, sceneId);
      const nextWorldData = withDynamicWorldData(worldData, save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, nextWorldData),
        context: buildContext(save, nextWorldData),
        data: {
          action: "scene_close",
          scene_id: res.scene.id,
          anchor_room_id: res.anchor_room_id,
          player_returned: res.player_returned,
          returned_npcs: res.returned_npcs,
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid story scene action '${action}'.`,
      "Use: story scene <create|list|enter|close>"
    );
  }

  if (sub === "board") {
    const action = (args[1] || "list").trim().toLowerCase();
    const room = worldData.roomsById?.[save.player.room_id];
    const boardState = ensureBoardState(save);

    if (action === "list") {
      const boardView = generateBoardTasksForRoom(save, room, lang);
      const cycleInfo = getBoardCycleInfo(save);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: {
          action: "board_list",
          in_board_room: Boolean(boardView),
          board: boardView,
          cycle_info: cycleInfo,
          active_tasks: boardState.active,
          completed_count: boardState.completed_count,
          available_cities: ["fuzhou", "hengyang", "luoyang", "meizhuang"],
        },
      });
    }

    if (action === "accept") {
      const taskId = String(args[2] || flags.id || "").trim();
      if (!taskId) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          "Missing task_id for story board accept.",
          "Use: story board accept <task_id>"
        );
      }
      const res = acceptBoardTask(save, room, taskId, rng, lang);
      const nextWorldData = withDynamicWorldData(worldData, save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, nextWorldData),
        context: buildContext(save, nextWorldData),
        data: {
          action: "board_accept",
          accepted: res.task,
          active_count: res.active_count,
          ...Object.fromEntries(Object.entries(res).filter(([k]) => k !== "task" && k !== "active_count")),
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    if (action === "complete") {
      const taskId = String(args[2] || flags.id || "").trim();
      if (!taskId) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          "Missing task_id for story board complete.",
          "Use: story board complete <task_id>"
        );
      }
      const res = completeBoardTask(save, room, taskId, rng, worldData, lang);
      const nextWorldData = withDynamicWorldData(worldData, save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world", "story_db"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, nextWorldData),
        context: buildContext(save, nextWorldData),
        data: {
          action: "board_complete",
          ...res,
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    if (action === "abandon") {
      const taskId = String(args[2] || flags.id || "").trim();
      if (!taskId) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          "Missing task_id for story board abandon.",
          "Use: story board abandon <task_id>"
        );
      }
      const res = abandonBoardTask(save, taskId);
      const nextWorldData = withDynamicWorldData(worldData, save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world", "story_db"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, nextWorldData),
        context: buildContext(save, nextWorldData),
        data: {
          action: "board_abandon",
          ...res,
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid story board action '${action}'.`,
      "Use: story board <list|accept|complete|abandon> [task_id]"
    );
  }

  if (sub === "encounter") {
    const action = (args[1] || "roll").trim().toLowerCase();

    if (action === "table") {
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: {
          action: "encounter_table",
          die: "d21",
          faces: D21_ENCOUNTER_TABLE.map((e) => {
            const tpl = worldData.npcsById?.[e.npc_id];
            return {
              face: e.face,
              npc_id: e.npc_id,
              name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : e.npc_id,
              faction: e.faction,
              alignment: e.alignment,
            };
          }),
        },
      });
    }

    if (action === "clear") {
      const cleared = clearActiveEncounter(save);
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        data: {
          action: "encounter_clear",
          cleared: Boolean(cleared),
          ...(cleared ? { npc_id: cleared.npc_id, restored_room_id: cleared.original_room_id } : {}),
        },
      });
    }

    if (action === "roll") {
      const taskSource = String(flags.source || flags.task || "jianghu_task").trim();
      const forcedRoll = flags.roll !== undefined ? flags.roll : null;
      const encounter = rollD21Encounter(save, worldData, rng, { taskSource, forcedRoll, lang });
      save.player.turn_count = (save.player.turn_count ?? 0) + 1;
      persistSave(activeSlot, save, ["meta", "player", "world"]);
      return buildSuccessEnvelope({
        activeSlot,
        lang,
        hud: buildHud(save, worldData),
        context: buildContext(save, worldData),
        events: [
          {
            type: "D21_STORY_ENCOUNTER",
            die: "d21",
            roll: encounter.roll,
            npc_id: encounter.npc_id,
            npc_name: encounter.npc_name,
            stance_tier: encounter.gm_guidance.stance_tier,
            detail: encounter.gm_guidance.directive,
          },
        ],
        data: {
          action: "encounter_roll",
          encounter,
        },
        gmHint: maybeGmHint(save.player, config, { lang }),
      });
    }

    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid story encounter action '${action}'.`,
      "Use: story encounter <roll|table|clear> [--source <yamen|escort|sect>] [--roll <1-21>]"
    );
  }

  throw new SoftError(
    ERROR_CODES.INVALID_ARGS,
    `Invalid story subcommand '${sub}'.`,
    "Use: story <query|advance|record|clue|item|quest|scene|board|encounter|ending>"
  );
}
