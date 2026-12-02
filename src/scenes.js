import { ERROR_CODES, SoftError } from "./errors.js";
import { formatVirtualTime } from "./time.js";

const OPPOSITE_DIR = Object.freeze({
  north: "south",
  south: "north",
  east: "west",
  west: "east",
});

const MAX_ACTIVE_SCENES = 2;
const MAX_ROOMS_PER_SCENE = 12;

export function ensureTempScenes(save) {
  if (!save.world) save.world = {};
  if (!save.world.temp_scenes || typeof save.world.temp_scenes !== "object") {
    save.world.temp_scenes = {};
  }
  return save.world.temp_scenes;
}

export function getActiveTempRooms(save) {
  const scenes = save?.world?.temp_scenes;
  if (!scenes || typeof scenes !== "object") return [];
  const list = [];
  for (const sc of Object.values(scenes)) {
    if (!sc || !sc.active || !Array.isArray(sc.rooms)) continue;
    for (const r of sc.rooms) {
      list.push(r);
    }
  }
  return list;
}

function sanitizeId(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

function normalizeBilingual(val, fallback) {
  if (val && typeof val === "object" && (val.zh || val.en)) {
    return { zh: String(val.zh || val.en), en: String(val.en || val.zh) };
  }
  const s = String(val || fallback || "").trim();
  return { zh: s, en: s };
}

function buildDefaultPresetRooms(sceneId, sceneName, mainDesc, anchorRoom) {
  const regionId = `scene_${sceneId}`;
  const entryId = `${regionId}_entry`;
  const mainId = `${regionId}_main`;
  const backId = `${regionId}_back`;
  const worldCoord = anchorRoom?.world_coord ?? { x: 0, y: 0 };

  return [
    {
      id: entryId,
      region: regionId,
      region_name: sceneName,
      is_temp_scene: true,
      scene_id: sceneId,
      anchor_room_id: anchorRoom.id,
      world_coord: worldCoord,
      name: { zh: `${sceneName.zh}·官道岔口`, en: `${sceneName.en} Roadside Entry` },
      desc: {
        zh: `通往${sceneName.zh}的临时岔路，车辙与足迹杂乱，往南可深入主场景，随时可用 go leave 退回官道。`,
        en: `A roadside turnoff leading into ${sceneName.en}. Head south into the main area, or use 'go leave' to return to the main road.`,
      },
      coord: { x: 0, y: 0 },
      exits: { south: mainId },
      safe_rest: false,
    },
    {
      id: mainId,
      region: regionId,
      region_name: sceneName,
      is_temp_scene: true,
      scene_id: sceneId,
      anchor_room_id: anchorRoom.id,
      world_coord: worldCoord,
      name: sceneName,
      desc: mainDesc || {
        zh: `此处正是${sceneName.zh}核心所在，四周风声鹤唳，江湖风波一触即发。`,
        en: `The heart of ${sceneName.en}, tense with an unfolding Jianghu encounter.`,
      },
      coord: { x: 0, y: 1 },
      exits: { north: entryId, east: backId },
      safe_rest: false,
    },
    {
      id: backId,
      region: regionId,
      region_name: sceneName,
      is_temp_scene: true,
      scene_id: sceneId,
      anchor_room_id: anchorRoom.id,
      world_coord: worldCoord,
      name: { zh: `${sceneName.zh}·后院密林`, en: `${sceneName.en} Rear Clearing` },
      desc: {
        zh: `${sceneName.zh}后方的僻静处，草木掩映，可暂避锋芒或伏兵周旋。`,
        en: `A secluded rear clearing behind ${sceneName.en}, suitable for ambush or cover.`,
      },
      coord: { x: 1, y: 1 },
      exits: { west: mainId },
      safe_rest: false,
    },
  ];
}

export function createTempScene(save, worldData, { rawId, name, desc, anchorRoomId, roomsSpec, lang = "zh" }) {
  const scenes = ensureTempScenes(save);
  const activeCount = Object.values(scenes).filter((s) => s && s.active && !s.is_board_scene).length;
  if (activeCount >= MAX_ACTIVE_SCENES) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Active temporary scene limit (${MAX_ACTIVE_SCENES}) reached.`,
      "Close an older temporary scene first: story scene close <scene_id>"
    );
  }

  const sceneId = sanitizeId(rawId || `roadside_${Object.keys(scenes).length + 1}`);
  if (!sceneId) {
    throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid temporary scene id.");
  }
  if (scenes[sceneId]?.active) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Temporary scene '${sceneId}' is already active.`,
      `Use a different --id or close it first: story scene close ${sceneId}`
    );
  }

  const fallbackAnchor = worldData.roomsById?.[save.player.room_id]?.is_temp_scene
    ? worldData.roomsById[save.player.room_id].anchor_room_id
    : save.player.room_id;
  const resolvedAnchorId = anchorRoomId || fallbackAnchor || "road";
  const anchorRoom = worldData.roomsById?.[resolvedAnchorId];
  if (!anchorRoom || anchorRoom.is_temp_scene) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Invalid anchor room '${resolvedAnchorId}' for temporary scene.`,
      "Provide a permanent room id via --anchor <room_id>."
    );
  }

  const sceneName = normalizeBilingual(name, sceneId);
  const regionId = `scene_${sceneId}`;
  let rooms = [];

  if (roomsSpec && Array.isArray(roomsSpec) && roomsSpec.length > 0) {
    if (roomsSpec.length > MAX_ROOMS_PER_SCENE) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Temporary scene supports at most ${MAX_ROOMS_PER_SCENE} rooms (got ${roomsSpec.length}).`
      );
    }
    const idMap = new Map();
    const rawIds = roomsSpec.map((r, idx) => sanitizeId(r.id || `r${idx + 1}`));
    for (const rid of rawIds) {
      const fullId = rid.startsWith(`${regionId}_`) ? rid : `${regionId}_${rid}`;
      if (worldData.roomsById?.[fullId]) {
        throw new SoftError(ERROR_CODES.INVALID_ARGS, `Temporary room id '${fullId}' collides with an existing room.`);
      }
      idMap.set(rid, fullId);
      idMap.set(fullId, fullId);
    }

    const usedCoords = new Set();
    rooms = roomsSpec.map((r, idx) => {
      const rid = rawIds[idx];
      const fullId = idMap.get(rid);
      let coord = r.coord && Number.isInteger(r.coord.x) && Number.isInteger(r.coord.y)
        ? { x: r.coord.x, y: r.coord.y }
        : { x: idx % 3, y: Math.floor(idx / 3) };
      while (usedCoords.has(`${coord.x},${coord.y}`)) {
        coord = { x: coord.x + 1, y: coord.y };
      }
      usedCoords.add(`${coord.x},${coord.y}`);

      const exits = {};
      if (r.exits && typeof r.exits === "object") {
        for (const [dir, dest] of Object.entries(r.exits)) {
          if (!OPPOSITE_DIR[dir]) continue;
          const mapped = idMap.get(sanitizeId(dest)) || idMap.get(String(dest));
          if (mapped && mapped !== fullId) {
            exits[dir] = mapped;
          }
        }
      }
      return {
        id: fullId,
        region: regionId,
        region_name: sceneName,
        is_temp_scene: true,
        scene_id: sceneId,
        anchor_room_id: resolvedAnchorId,
        world_coord: anchorRoom.world_coord ?? { x: 0, y: 0 },
        name: normalizeBilingual(r.name, `${sceneName.zh}·房间${idx + 1}`),
        desc: normalizeBilingual(r.desc, `${sceneName.zh}中的一处临时落脚点。`),
        coord,
        exits,
        safe_rest: Boolean(r.safe_rest),
      };
    });

    // Auto-mirror reciprocal exits so player never gets trapped in a one-way temp room
    const byId = Object.fromEntries(rooms.map((r) => [r.id, r]));
    for (const r of rooms) {
      for (const [dir, destId] of Object.entries(r.exits)) {
        const opp = OPPOSITE_DIR[dir];
        const dest = byId[destId];
        if (dest && opp && !dest.exits[opp]) {
          dest.exits[opp] = r.id;
        }
      }
    }
    // If multiple rooms had no exits specified, chain them linearly north/south
    if (rooms.length > 1 && rooms.every((r) => Object.keys(r.exits).length === 0)) {
      for (let i = 0; i < rooms.length - 1; i += 1) {
        rooms[i].exits.south = rooms[i + 1].id;
        rooms[i + 1].exits.north = rooms[i].id;
        rooms[i + 1].coord = { x: 0, y: i + 1 };
      }
      rooms[0].coord = { x: 0, y: 0 };
    }
  } else {
    const mainDesc = desc ? normalizeBilingual(desc, "") : null;
    rooms = buildDefaultPresetRooms(sceneId, sceneName, mainDesc, anchorRoom);
  }

  const scene = {
    id: sceneId,
    name: sceneName,
    region: regionId,
    anchor_room_id: resolvedAnchorId,
    entry_room_id: rooms[0].id,
    active: true,
    created_at: formatVirtualTime(save.world.time?.total_ke ?? 0, lang),
    rooms,
  };
  scenes[sceneId] = scene;
  return scene;
}

export function enterTempScene(save, sceneId) {
  const scenes = ensureTempScenes(save);
  const scene = scenes[sceneId];
  if (!scene || !scene.active) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Active temporary scene '${sceneId}' not found.`,
      "Use 'story scene list' to inspect active temporary scenes."
    );
  }
  save.player.room_id = scene.entry_room_id;
  if (!save.player.explored_rooms.includes(scene.entry_room_id)) {
    save.player.explored_rooms.push(scene.entry_room_id);
  }
  for (const npcState of Object.values(save.world.npcs || {})) {
    if (npcState?.alive && npcState.is_companion) {
      npcState.room_id = scene.entry_room_id;
    }
  }
  return scene;
}

export function closeTempScene(save, worldData, sceneId) {
  const scenes = ensureTempScenes(save);
  const scene = scenes[sceneId];
  if (!scene || !scene.active) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Active temporary scene '${sceneId}' not found.`,
      "Use 'story scene list' to inspect active temporary scenes."
    );
  }
  const sceneRoomIds = new Set(scene.rooms.map((r) => r.id));
  const anchorId = scene.anchor_room_id || "road";
  scene.active = false;

  let playerReturned = false;
  if (sceneRoomIds.has(save.player.room_id)) {
    save.player.room_id = anchorId;
    playerReturned = true;
    if (!save.player.explored_rooms.includes(anchorId)) {
      save.player.explored_rooms.push(anchorId);
    }
  }

  const returnedNpcs = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (!npcState) continue;
    if (sceneRoomIds.has(npcState.room_id)) {
      const tplRoom = worldData.npcsById?.[npcId]?.room_id;
      npcState.room_id = npcState.is_companion ? save.player.room_id : (tplRoom || anchorId);
      returnedNpcs.push({ npc_id: npcId, to: npcState.room_id });
    }
  }

  return { scene, anchor_room_id: anchorId, player_returned: playerReturned, returned_npcs: returnedNpcs };
}
