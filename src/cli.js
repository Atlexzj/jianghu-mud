import { ERROR_CODES, SoftError } from "./errors.js";

const BOOLEAN_FLAGS = new Set(["help", "h", "stdin", "pin", "confirm", "refill", "search", "enter", "force"]);

export const COMMANDS = Object.freeze({
  save: {
    group: "save_lang",
    usage: "save <list|new|load|copy|delete|reset> [args]",
    description: "Manage save slots (list, create, load, snapshot copy, delete, reset).",
    options: ["--name <name>", "--sect <sect>", "--attrs <str,int,con,dex>", "--age <16-95>", "--lang <zh|en>", "--stdin", "--confirm"],
  },
  lang: {
    group: "save_lang",
    usage: "lang <zh|en>",
    description: "Switch active save language and redraw map.svg / ascii_map.",
    options: [],
  },
  look: {
    group: "perception_move",
    usage: "look [target_id] [--search]",
    description: "Inspect current room, exits, NPCs, ground items, or spend 1 shichen carefully searching (--search).",
    options: ["--search"],
  },
  go: {
    group: "perception_move",
    usage: "go <north|south|east|west> | go travel [dest] [--by <walk|carriage|horse|boat>] | go fly <room_id>",
    description: "Move to an adjacent room (1 Ke, 1 Food, 1 Jingli), or fly directly to any room via Sword Flight (Shushan Immortal).",
    options: ["--fly <room_id>"],
  },
  status: {
    group: "perception_move",
    usage: "status",
    description: "Show attributes, dynamic stats, skills, enabled slots, jiali, identity, and player memories.",
    options: [],
  },
  bag: {
    group: "perception_move",
    usage: "bag",
    description: "Show silver, equipped weapon, regular items, flask charges, and quest items.",
    options: [],
  },
  train: {
    group: "cultivation",
    usage: "train <meditate|practice|alchemy> [--skill <skill_id>] [--shichen <1-6>] [--days <1-360>|--months <1-600>|--years <1-100>]",
    description: "Meditate (short shichen or long-term seclusion), practice skills, or refine Shushan elixirs (alchemy: 1/month, 3 days in quiet locations).",
    options: ["--skill <skill_id>", "--shichen <1-6>", "--days <1-360>", "--months <1-600>", "--years <1-100>"],
  },
  enable: {
    group: "cultivation",
    usage: "enable <force|sword|dodge> <skill_id|none>",
    description: "Enable or clear a special martial art in a slot; clamps jiali on force change.",
    options: [],
  },
  jiali: {
    group: "cultivation",
    usage: "jiali <value>",
    description: "Set Neili infusion per active strike (0 to effective Neigong level).",
    options: [],
  },
  rest: {
    group: "cultivation",
    usage: "rest",
    description: "Rest for 2 shichen (16 Ke): 3 taels full restore at Inn, or free nap where allowed.",
    options: [],
  },
  exert: {
    group: "cultivation",
    usage: "exert <recover|qingxin|huti|tianyan <npc_id>>",
    description: "Circulate Qi outside combat (recover) or cast Shushan Daoist spells (qingxin, huti, tianyan <npc_id>).",
    options: [],
  },
  use: {
    group: "interaction_combat",
    usage: "use <item_id> [--refill]",
    description: "Equip weapon, consume medicine/rations, drink from flask, or refill flask.",
    options: ["--refill"],
  },
  take: {
    group: "interaction_combat",
    usage: "take <item_id>",
    description: "Pick up a ground item or draw well water (take water_bucket at well).",
    options: [],
  },
  trade: {
    group: "interaction_combat",
    usage: "trade <list|buy|sell> [item_id] [qty]",
    description: "Inspect merchant inventory or buy/sell items in the current room.",
    options: [],
  },
  talk: {
    group: "interaction_combat",
    usage: "talk <npc_id> [quest [quest_id] | teach <skill_id> | give <item_id> | pill <consume|regift> <pill_id> [recipient_id]]",
    description: "Converse with an NPC, learn/teach mortal martial arts, gift items/elixirs, trigger affinity perks, or manage quests.",
    options: ["--npc-choice <consume|keep>"],
  },
  fight: {
    group: "interaction_combat",
    usage: "fight <npc_id> [--mode <spar|kill>] [--stance <aggro|defend|evade>] [--action <attack|perform|exert|yujian|dao|flee>] [--spell <wulei|qingxin|huti>]",
    description: "Start or continue segmented combat (3-5 exchanges per segment), including Shushan flying-sword & Daoist spell actions.",
    options: [
      "--mode <spar|kill>",
      "--stance <aggro|defend|evade>",
      "--action <attack|perform|exert|yujian|dao|flee>",
      "--spell <wulei|qingxin|huti>",
    ],
  },
  check: {
    group: "sandbox_aux",
    usage: "check --skill <attr|skill_id|dao> --diff <easy|normal|hard> [--target <npc_id> --tactic <ambush|impaired|unbalanced|stealth>] [--cost <neili:n|jingli:n>]",
    description: "Execute a TRPG d20 check or tactical outsmarting maneuver against an eligible NPC.",
    options: ["--skill <attr|skill|dao>", "--diff <easy|normal|hard>", "--target <npc_id>", "--tactic <ambush|impaired|unbalanced>", "--cost <neili:n|jingli:n>"],
  },
  "event-effect": {
    group: "sandbox_aux",
    usage: "event-effect [--silver <n>] [--hp <n>] [--neili <n>] [--affinity <npc:n>] [--flag <k=v>] [--branch <branch_id>] [--move-npc <npc:room>] [--note <text>]",
    description: "Apply sandbox effects, sb_ flags, dynamic NPC relocation, or bridge improvised narrative into preset major story branches.",
    options: ["--silver <n>", "--hp <n>", "--neili <n>", "--affinity <npc:n>", "--sect-affinity <sect:n>", "--flag <k=v>", "--branch <branch_id>", "--move-npc <npc:room>", "--sect <sect>", "--title <title>", "--reveal-immortal <npc_id>", "--relation <npc:role>", "--note <text>"],
  },
  memory: {
    group: "sandbox_aux",
    usage: "memory add --target <entity_id> [--pin] [--stdin] <text>",
    description: "Record a concise Jianghu chronicle entry for player, npc:<id>, or room:<id>.",
    options: ["--target <id>", "--pin", "--stdin"],
  },
  story: {
    group: "sandbox_aux",
    usage: "story <query|advance|record|clue|item|quest|scene|board|encounter|ending> [options]",
    description: "Query or advance the 9-node relational Xiaoao Jianghu story graph, player choices log, rumors, NPC personas, and autonomous world endings.",
    options: ["--node <id>", "--status <dormant|brewing|resolved>", "--outcome <id>", "--trajectory <id>", "--rumor <text>", "--summary <text>", "--tags <a,b>", "--tag <tag>", "--npc <id>", "--stdin"],
  },
  sect: {
    group: "cultivation",
    usage: "sect <info|join|chore|coach|learn|leave|apprentice|consult-secret|mission> [args]",
    description: "Manage sect admission via outer stewards, chores/contribution, coaching, low-tier skills, leave-sect, inner-disciple apprenticeship, and one-shot secret art consultation.",
    options: [],
  },
  guide: {
    group: "sandbox_aux",
    usage: "guide <combat|sandbox|memory|xiaoao>",
    description: "Read detailed rules module for combat, sandbox checks, or memory management.",
    options: [],
  },
});

/**
 * Parse CLI arguments into { command, positional, flags }.
 */
export function parseArgs(argv) {
  const tokens = Array.from(argv);
  const positional = [];
  const flags = Object.create(null);

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === "-h" || token === "--help") {
      flags.help = true;
      continue;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        flags[key] = BOOLEAN_FLAGS.has(key) ? val !== "false" : val;
        continue;
      }
      const key = token.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }
      const next = tokens[i + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          `Missing value for option --${key}.`,
          `Provide a value after --${key}.`
        );
      }
      flags[key] = next;
      i += 1;
      continue;
    }
    positional.push(token);
  }

  const command = positional.length > 0 ? positional[0] : null;
  const args = positional.slice(1);
  return { command, args, flags };
}

/**
 * Read complete UTF-8 text from standard input (used by --stdin).
 */
export async function readStdinUtf8() {
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
  }
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}
