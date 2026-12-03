import { loadConfig } from "./config.js";
import { loadWorldData, withDynamicWorldData } from "./data.js";
import { COMMANDS, parseArgs, readStdinUtf8 } from "./cli.js";
import { handleCheck } from "./commands/check.js";
import {
  handleEnable,
  handleExert,
  handleJiali,
  handleRest,
  handleTrain,
} from "./commands/cultivation.js";
import { handleEventEffect } from "./commands/event_effect.js";
import { handleBag, handleGo, handleLook, handleStatus } from "./commands/explore.js";
import { handleFight } from "./commands/fight.js";
import { handleTake, handleTrade, handleUse } from "./commands/items.js";
import { handleLang } from "./commands/lang.js";
import { handleMemory } from "./commands/memory.js";
import { handleSave } from "./commands/save.js";
import { handleSect } from "./commands/sect.js";
import { handleStory } from "./commands/story.js";
import { handleTalk } from "./commands/talk.js";
import { buildErrorEnvelope, buildSuccessEnvelope, writeEnvelope } from "./envelope.js";
import { ERROR_CODES, SoftError } from "./errors.js";
import { buildContext, buildHud } from "./presenter.js";
import { createRng } from "./rng.js";
import { loadSave, persistSave, readActiveSlot, saveExists } from "./storage.js";

function buildHelpData(command) {
  const totalCmds = Object.keys(COMMANDS).length;
  if (!command) {
    return {
      overview: `LLMD CLI v0.5.1 (${totalCmds} subcommands)`,
      commands: Object.entries(COMMANDS).map(([name, meta]) => ({
        name,
        group: meta.group,
        usage: meta.usage,
        description: meta.description,
      })),
    };
  }
  const meta = COMMANDS[command];
  if (!meta) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Unknown command: ${command}`,
      `Run --help to list all ${totalCmds} available subcommands.`
    );
  }
  return {
    command,
    ...meta,
  };
}

function getActiveContextMeta(config) {
  const activeSlot = readActiveSlot();
  if (activeSlot && saveExists(activeSlot)) {
    const save = loadSave(activeSlot);
    return {
      activeSlot,
      save,
      lang: save.meta.lang === "en" ? "en" : "zh",
    };
  }
  return {
    activeSlot: null,
    save: null,
    lang: config.default_language === "en" ? "en" : "zh",
  };
}

function handleGuide({ args, config, worldData }) {
  const topic = args[0];
  const validTopics = Object.keys(worldData.guides);
  if (!topic || !validTopics.includes(topic)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid or missing guide topic: ${topic ?? "(none)"}`,
      `Use one of: ${validTopics.map((t) => `guide ${t}`).join(", ")}`
    );
  }
  const { activeSlot, save, lang } = getActiveContextMeta(config);
  const entry = worldData.guides[topic];
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: save ? buildHud(save, worldData) : null,
    context: save ? buildContext(save, worldData) : null,
    data: {
      topic,
      title: entry.title[lang],
      content: entry.content[lang],
    },
  });
}

export async function runCli(argv = process.argv.slice(2)) {
  const config = loadConfig();
  const worldData = loadWorldData();

  let activeMeta = {
    activeSlot: null,
    save: null,
    lang: config.default_language === "en" ? "en" : "zh",
  };

  try {
    activeMeta = getActiveContextMeta(config);
    if (activeMeta.save && activeMeta.save.world) {
      if (!activeMeta.save.world.npcs || typeof activeMeta.save.world.npcs !== "object") {
        activeMeta.save.world.npcs = {};
      }
      const LEGACY_NPC_ROOM_MIGRATIONS = {
        ren_woxing: { from: "meizhuang", to: "meizhuang_dungeon", skipIfFlag: "ren_woxing_freed" },
        qu_yang: { from: "liu_manor", to: "hengyang_valley", requireDormantNode: "golden_basin" },
        fei_bin: { from: "songshan", to: "songshan_hall" },
        zuo_lengchan: { from: "songshan", to: "songshan_junji" },
        dongfang_bubai: { from: "heimuya", to: "heimuya_garden" },
        fangsheng: { from: "shaolin", to: "shaolin_damo" },
      };
      const activeEncNpcId = activeMeta.save.world.active_encounter?.npc_id ?? null;
      let worldMigrated = false;
      for (const npc of worldData.npcs) {
        if (!activeMeta.save.world.npcs[npc.id]) {
          activeMeta.save.world.npcs[npc.id] = {
            room_id: npc.room_id,
            alive: true,
            hp: npc.hp_max,
            hp_max: npc.hp_max,
            neili: npc.neili_max,
            neili_max: npc.neili_max,
            affinity: 0,
            respawn_at_ke: null,
            tactical_debuff: null,
            last_spar_day: null,
          };
          worldMigrated = true;
          continue;
        }
        const mig = LEGACY_NPC_ROOM_MIGRATIONS[npc.id];
        const st = activeMeta.save.world.npcs[npc.id];
        if (
          mig &&
          st.room_id === mig.from &&
          !st.is_companion &&
          activeEncNpcId !== npc.id &&
          worldData.roomsById[mig.to] &&
          !(mig.skipIfFlag && activeMeta.save.world.flags?.[mig.skipIfFlag]) &&
          !(
            mig.requireDormantNode &&
            activeMeta.save.story_db?.nodes?.[mig.requireDormantNode]?.status &&
            activeMeta.save.story_db.nodes[mig.requireDormantNode].status !== "dormant"
          )
        ) {
          st.room_id = mig.to;
          worldMigrated = true;
        }
      }
      if (worldMigrated && activeMeta.activeSlot) {
        persistSave(activeMeta.activeSlot, activeMeta.save, ["world"]);
      }
    }
    const parsed = parseArgs(argv);
    const { command, args, flags } = parsed;

    const seed = config.debug_mode && flags.seed !== undefined ? Number(flags.seed) : null;
    if (config.debug_mode && flags.seed !== undefined && !Number.isFinite(seed)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid --seed value: ${flags.seed}`,
        "Provide an integer seed when debug_mode is true."
      );
    }
    const rng = createRng({ debugMode: config.debug_mode, seed });

    if (flags.help || !command) {
      const helpData = buildHelpData(command);
      const env = buildSuccessEnvelope({
        activeSlot: null,
        lang: activeMeta.lang,
        hud: null,
        context: null,
        data: helpData,
        debug: config.debug_mode ? { rng_seeded: rng.seeded, seed: rng.seed } : null,
      });
      writeEnvelope(env);
      return;
    }

    if (!COMMANDS[command]) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Unknown subcommand: ${command}`,
        `Run --help to list all ${Object.keys(COMMANDS).length} subcommands.`
      );
    }

    if (flags.stdin) {
      flags._stdinText = await readStdinUtf8();
    }

    let env;
    if (command === "guide") {
      env = handleGuide({ args, config, worldData });
    } else if (command === "save") {
      env = handleSave({ args, flags, config, worldData, rng });
    } else if (command === "lang") {
      env = handleLang({ args, config, worldData });
    } else if (!activeMeta.save) {
      throw new SoftError(
        ERROR_CODES.NO_ACTIVE_SAVE,
        "No active save slot selected. Create or load a save first.",
        "Run: save list or save new [slot_id] --name \"<name>\""
      );
    } else {
      const ended = Boolean(activeMeta.save.world?.flags?.game_ended);
      const storySub = command === "story" ? (args[0] || "query") : null;
      const isAllowedWhenEnded =
        command === "look" ||
        command === "status" ||
        command === "bag" ||
        (command === "story" && (storySub === "query" || (storySub === "ending" && flags.trajectory === undefined)));
      if (ended && !isAllowedWhenEnded) {
        const endInfo = activeMeta.save.story_db?.world_ending;
        throw new SoftError(
          ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
          `Game has ended (${endInfo?.name ?? endInfo?.id ?? "world_ending"}). Summarize the Jianghu chronicle and deliver the epilogue; no further world progression is allowed.`,
          "Inspect the ending via 'story query', or start a new run via 'save new ...' / 'save reset --confirm'."
        );
      }
      const dynamicWorldData = withDynamicWorldData(worldData, activeMeta.save);
      const ctx = {
        args,
        flags,
        save: activeMeta.save,
        activeSlot: activeMeta.activeSlot,
        worldData: dynamicWorldData,
        config,
        rng,
      };
      switch (command) {
        case "look":
          env = handleLook(ctx);
          break;
        case "go":
          env = handleGo(ctx);
          break;
        case "status":
          env = handleStatus(ctx);
          break;
        case "bag":
          env = handleBag(ctx);
          break;
        case "use":
          env = handleUse(ctx);
          break;
        case "take":
          env = handleTake(ctx);
          break;
        case "trade":
          env = handleTrade(ctx);
          break;
        case "talk":
          env = handleTalk(ctx);
          break;
        case "enable":
          env = handleEnable(ctx);
          break;
        case "jiali":
          env = handleJiali(ctx);
          break;
        case "rest":
          env = handleRest(ctx);
          break;
        case "exert":
          env = handleExert(ctx);
          break;
        case "train":
          env = handleTrain(ctx);
          break;
        case "fight":
          env = handleFight(ctx);
          break;
        case "check":
          env = handleCheck(ctx);
          break;
        case "event-effect":
          env = handleEventEffect(ctx);
          break;
        case "memory":
          env = handleMemory(ctx);
          break;
        case "sect":
          env = handleSect(ctx);
          break;
        case "story":
          env = handleStory(ctx);
          break;
        default:
          throw new SoftError(
            ERROR_CODES.INVALID_ARGS,
            `Subcommand '${command}' will be implemented in an upcoming stage.`,
            COMMANDS[command].usage
          );
      }
    }

    if (config.debug_mode) {
      env.debug = {
        ...(env.debug || {}),
        rng_seeded: rng.seeded,
        seed: rng.seed,
        trace: rng.getTrace(),
      };
    }
    writeEnvelope(env);
  } catch (err) {
    if (err instanceof SoftError) {
      writeEnvelope(
        buildErrorEnvelope(err, {
          activeSlot: activeMeta.activeSlot,
          lang: activeMeta.lang,
          hud: activeMeta.save ? buildHud(activeMeta.save, worldData) : null,
          context: activeMeta.save ? buildContext(activeMeta.save, worldData) : null,
        })
      );
      process.exitCode = 0;
      return;
    }
    process.stderr.write(`${err?.stack || err}\n`);
    process.exitCode = 1;
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("index.js") || process.argv[1].endsWith("index.mjs"));

if (isDirectRun) {
  await runCli();
}
