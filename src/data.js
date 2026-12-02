import { getActiveTempRooms } from "./scenes.js";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./paths.js";

function readJson(filename) {
  const fullPath = path.join(DATA_DIR, filename);
  return JSON.parse(fs.readFileSync(fullPath, "utf8"));
}

const REGION_LOAD_ORDER = [
  "qingshui",
  "fuzhou",
  "luoyang",
  "hengyang",
  "huashan",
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
  "palace",
];

function readRoomsDirectory() {
  const roomsDir = path.join(DATA_DIR, "rooms");
  if (!fs.existsSync(roomsDir)) {
    return readJson("rooms.json");
  }
  const files = fs
    .readdirSync(roomsDir)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => {
      const ra = a.replace(/\.json$/, "");
      const rb = b.replace(/\.json$/, "");
      const ia = REGION_LOAD_ORDER.indexOf(ra);
      const ib = REGION_LOAD_ORDER.indexOf(rb);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  const merged = [];
  const seenIds = new Set();
  for (const file of files) {
    const chunk = JSON.parse(fs.readFileSync(path.join(roomsDir, file), "utf8"));
    if (!Array.isArray(chunk)) continue;
    for (const room of chunk) {
      if (seenIds.has(room.id)) {
        throw new Error(`Duplicate room id '${room.id}' in src/data/rooms/${file}`);
      }
      seenIds.add(room.id);
      merged.push(room);
    }
  }
  return merged;
}

function indexById(list) {
  const map = Object.create(null);
  for (const item of list) {
    map[item.id] = item;
  }
  return Object.freeze(map);
}

/**
 * Load all 6 read-only static world template files from src/data/.
 */
export function loadWorldData() {
  const rooms = Object.freeze(readRoomsDirectory());
  const skills = Object.freeze(readJson("skills.json"));
  const npcs = Object.freeze(readJson("npcs.json"));
  const items = Object.freeze(readJson("items.json"));
  const quests = Object.freeze(readJson("quests.json"));
  const guides = Object.freeze(readJson("guides.json"));

  return Object.freeze({
    rooms,
    roomsById: indexById(rooms),
    skills,
    skillsById: indexById(skills),
    npcs,
    npcsById: indexById(npcs),
    items,
    itemsById: indexById(items),
    quests,
    questsById: indexById(quests),
    guides,
  });
}

/**
 * Overlay active temporary sandbox rooms and dynamic task NPCs (e.g. bandit lair / escort ambush)
 * from the current save onto base worldData.
 */
export function withDynamicWorldData(baseWorldData, save) {
  const tempRooms = getActiveTempRooms(save);
  const dynNpcMap = save?.world?.dynamic_npcs;
  const dynNpcs = dynNpcMap && typeof dynNpcMap === "object" ? Object.values(dynNpcMap).filter(Boolean) : [];
  if (!tempRooms.length && !dynNpcs.length) return baseWorldData;

  const rooms = tempRooms.length ? [...baseWorldData.rooms, ...tempRooms] : baseWorldData.rooms;
  const roomsById = tempRooms.length
    ? Object.assign(Object.create(null), baseWorldData.roomsById)
    : baseWorldData.roomsById;
  for (const r of tempRooms) {
    roomsById[r.id] = r;
  }

  const npcs = dynNpcs.length ? [...baseWorldData.npcs, ...dynNpcs] : baseWorldData.npcs;
  const npcsById = dynNpcs.length
    ? Object.assign(Object.create(null), baseWorldData.npcsById)
    : baseWorldData.npcsById;
  for (const n of dynNpcs) {
    npcsById[n.id] = n;
  }

  return {
    ...baseWorldData,
    rooms,
    roomsById,
    npcs,
    npcsById,
  };
}
