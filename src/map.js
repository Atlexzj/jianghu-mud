import fs from "node:fs";
import path from "node:path";
import { IMAGE_DIR, MAP_SVG_PATH } from "./paths.js";

function displayWidth(str) {
  let width = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

function centerPad(str, targetWidth) {
  const w = displayWidth(str);
  if (w >= targetWidth) return str;
  const left = Math.floor((targetWidth - w) / 2);
  const right = targetWidth - w - left;
  return `${" ".repeat(left)}${str}${" ".repeat(right)}`;
}

function isQingshuiRoom(room) {
  return !room?.region || room.region === "qingshui";
}

function renderRegionAsciiMap(worldData, explored, currentRoom, lang = "zh") {
  const regionId = currentRoom.region;
  const regionRooms = worldData.rooms.filter((r) => r.region === regionId && (!r.hidden_until_unlocked || explored.has(r.id)));
  const grid = new Map();
  for (const r of regionRooms) {
    grid.set(`${r.coord.x},${r.coord.y}`, r);
  }

  const minX = Math.min(...regionRooms.map((r) => r.coord.x));
  const maxX = Math.max(...regionRooms.map((r) => r.coord.x));
  const minY = Math.min(...regionRooms.map((r) => r.coord.y));
  const maxY = Math.max(...regionRooms.map((r) => r.coord.y));

  function cellLabel(x, y) {
    const room = grid.get(`${x},${y}`);
    if (!room) return "";
    if (!explored.has(room.id)) return "[?]";
    const name = room.name[lang] ?? room.name.zh;
    return room.id === currentRoom.id ? `[*${name}*]` : `[${name}]`;
  }

  const colWidths = [];
  for (let x = minX; x <= maxX; x += 1) {
    let maxW = 3;
    for (let y = minY; y <= maxY; y += 1) {
      const lbl = cellLabel(x, y);
      if (lbl) maxW = Math.max(maxW, displayWidth(lbl));
    }
    colWidths.push(maxW);
  }

  const regionTitle = currentRoom.region_name?.[lang] ?? currentRoom.region_name?.zh ?? regionId;
  const curName = currentRoom.name?.[lang] ?? currentRoom.name?.zh ?? currentRoom.id;
  const header =
    lang === "en"
      ? `=== ${regionTitle} Region Map (Current: ${curName}) ===`
      : `=== ${regionTitle}箱庭舆图（当前：${curName}）===`;

  const lines = [header];
  for (let y = minY; y <= maxY; y += 1) {
    const rowParts = [];
    for (let x = minX; x <= maxX; x += 1) {
      const colIdx = x - minX;
      rowParts.push(centerPad(cellLabel(x, y), colWidths[colIdx]));
      if (x < maxX) {
        const room = grid.get(`${x},${y}`);
        const eastRoom = grid.get(`${x + 1},${y}`);
        const linkedEast = Boolean(room && eastRoom && room.exits?.east === eastRoom.id);
        rowParts.push(linkedEast ? " - " : "   ");
      }
    }
    lines.push(rowParts.join("").trimEnd());

    if (y < maxY) {
      const connParts = [];
      for (let x = minX; x <= maxX; x += 1) {
        const colIdx = x - minX;
        const room = grid.get(`${x},${y}`);
        const southRoom = grid.get(`${x},${y + 1}`);
        const linkedSouth = Boolean(room && southRoom && room.exits?.south === southRoom.id);
        connParts.push(centerPad(linkedSouth ? "|" : "", colWidths[colIdx]));
        if (x < maxX) {
          connParts.push("   ");
        }
      }
      lines.push(connParts.join("").trimEnd());
    }
  }

  return lines.join("\n");
}

/**
 * Render the 5-line Qingshui Town ASCII map when inside Qingshui Town,
 * or the local sandbox region ASCII map when exploring any Jianghu region.
 */
export function renderAsciiMap(worldData, exploredRooms, currentRoomId, lang = "zh") {
  const explored = new Set(exploredRooms || []);
  const currentRoom = worldData.roomsById[currentRoomId];
  if (currentRoom && !isQingshuiRoom(currentRoom)) {
    return renderRegionAsciiMap(worldData, explored, currentRoom, lang);
  }

  const grid = new Map();
  for (const room of worldData.rooms) {
    if (!isQingshuiRoom(room)) continue;
    grid.set(`${room.coord.x},${room.coord.y}`, room);
  }

  function cellLabel(x, y) {
    const room = grid.get(`${x},${y}`);
    if (!room) return "";
    if (!explored.has(room.id)) return "[?]";
    const name = room.name[lang] ?? room.name.zh;
    return room.id === currentRoomId ? `[*${name}*]` : `[${name}]`;
  }

  const colWidths = [];
  for (let x = -2; x <= 2; x += 1) {
    let maxW = 3;
    for (let y = -1; y <= 1; y += 1) {
      const lbl = cellLabel(x, y);
      if (lbl) maxW = Math.max(maxW, displayWidth(lbl));
    }
    colWidths.push(maxW);
  }

  const sep = " - ";
  const blankSep = "   ";

  const line0 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad(cellLabel(0, -1), colWidths[2]),
    blankSep,
    " ".repeat(colWidths[3]),
    blankSep,
    " ".repeat(colWidths[4]),
  ].join("");

  const line1 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad("|", colWidths[2]),
    blankSep,
    " ".repeat(colWidths[3]),
    blankSep,
    " ".repeat(colWidths[4]),
  ].join("");

  const line2 = [
    centerPad(cellLabel(-2, 0), colWidths[0]),
    sep,
    centerPad(cellLabel(-1, 0), colWidths[1]),
    sep,
    centerPad(cellLabel(0, 0), colWidths[2]),
    sep,
    centerPad(cellLabel(1, 0), colWidths[3]),
    sep,
    centerPad(cellLabel(2, 0), colWidths[4]),
  ].join("");

  const line3 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad("|", colWidths[2]),
    blankSep,
    centerPad("|", colWidths[3]),
    blankSep,
    " ".repeat(colWidths[4]),
  ].join("");

  const line4 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad(cellLabel(0, 1), colWidths[2]),
    sep,
    centerPad(cellLabel(1, 1), colWidths[3]),
    sep,
    centerPad(cellLabel(2, 1), colWidths[4]),
  ].join("");

  return [line0, line1, line2, line3, line4].join("\n");
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapLabel(text, maxLen = 11) {
  if (text.length <= maxLen || !text.includes(" ")) {
    return [text];
  }
  const words = text.split(" ");
  const lines = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (`${current} ${w}`.length <= maxLen) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

/**
 * Render Xuan-paper ink-wash SVG map (dynamically scopes to Qingshui Town or the current Jianghu region sandbox).
 */
export function renderSvgMap(worldData, exploredRooms, currentRoomId, lang = "zh") {
  const explored = new Set(exploredRooms || []);
  const currentRoom = worldData.roomsById[currentRoomId];
  const inQingshui = !currentRoom || isQingshuiRoom(currentRoom);

  const visibleRooms = inQingshui
    ? worldData.rooms.filter((r) => isQingshuiRoom(r))
    : worldData.rooms.filter((r) => r.region === currentRoom.region && (!r.hidden_until_unlocked || explored.has(r.id)));

  const minX = Math.min(...visibleRooms.map((r) => r.coord.x));
  const minY = Math.min(...visibleRooms.map((r) => r.coord.y));
  const maxX = Math.max(...visibleRooms.map((r) => r.coord.x));
  const maxY = Math.max(...visibleRooms.map((r) => r.coord.y));

  const boxW = 148;
  const boxH = 62;
  const colStep = 176;
  const rowStep = 104;
  const originX = 40;
  const originY = 74;

  const svgW = Math.max(860, originX * 2 + (maxX - minX) * colStep + boxW);
  const svgH = Math.max(440, originY + (maxY - minY) * rowStep + boxH + 40);

  function boxCenter(room) {
    const col = room.coord.x - minX;
    const row = room.coord.y - minY;
    return {
      x: originX + col * colStep + boxW / 2,
      y: originY + row * rowStep + boxH / 2,
      rx: originX + col * colStep,
      ry: originY + row * rowStep,
    };
  }

  const visibleIds = new Set(visibleRooms.map((r) => r.id));
  const edgeLines = [];
  const seenEdges = new Set();
  for (const room of visibleRooms) {
    const a = boxCenter(room);
    for (const targetId of Object.values(room.exits || {})) {
      if (!visibleIds.has(targetId)) continue;
      const pairKey = [room.id, targetId].sort().join("--");
      if (seenEdges.has(pairKey)) continue;
      seenEdges.add(pairKey);
      const target = worldData.roomsById[targetId];
      if (!target) continue;
      const b = boxCenter(target);
      const bothExplored = explored.has(room.id) && explored.has(target.id);
      const stroke = bothExplored ? "#4a3f35" : "#b5a898";
      const dash = bothExplored ? "" : ' stroke-dasharray="5,4"';
      edgeLines.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="2.5"${dash}/>`
      );
    }
  }

  const nodes = [];
  for (const room of visibleRooms) {
    const pos = boxCenter(room);
    const isExplored = explored.has(room.id);
    const isCurrent = room.id === currentRoomId;

    if (!isExplored) {
      nodes.push(
        `<g>` +
          `<rect x="${pos.rx}" y="${pos.ry}" width="${boxW}" height="${boxH}" rx="6" fill="#efe6d5" stroke="#9a8b7a" stroke-width="1.5" stroke-dasharray="5,4"/>` +
          `<text x="${pos.x}" y="${pos.y + 6}" text-anchor="middle" font-size="18" font-family="serif" fill="#8b7d6b">?</text>` +
          `</g>`
      );
      continue;
    }

    const fill = isCurrent ? "#fdf2ee" : "#fbf7ee";
    const stroke = isCurrent ? "#b83b2a" : "#3c3228";
    const strokeW = isCurrent ? "3" : "1.8";
    const textFill = isCurrent ? "#a32919" : "#2b231b";
    const rawName = room.name[lang] ?? room.name.zh;
    const lines = lang === "en" ? wrapLabel(rawName, 16) : [rawName];
    const fontSize = lang === "en" ? (lines.length > 1 ? 10.5 : 11.5) : rawName.length > 9 ? 11 : rawName.length > 7 ? 12 : 14;

    let textSvg;
    if (lines.length === 1) {
      textSvg = `<text x="${pos.x}" y="${pos.y + 5}" text-anchor="middle" font-size="${fontSize}" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(lines[0])}</text>`;
    } else {
      textSvg =
        `<text x="${pos.x}" y="${pos.y - 3}" text-anchor="middle" font-size="${fontSize}" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(lines[0])}</text>` +
        `<text x="${pos.x}" y="${pos.y + 14}" text-anchor="middle" font-size="${fontSize}" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(lines[1])}</text>`;
    }

    const badge = isCurrent
      ? `<circle cx="${pos.rx + boxW - 12}" cy="${pos.ry + 12}" r="4.5" fill="#b83b2a"/>`
      : "";

    nodes.push(
      `<g>` +
        `<rect x="${pos.rx}" y="${pos.ry}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>` +
        badge +
        textSvg +
        `</g>`
    );
  }

  const regionTitle = currentRoom?.region_name?.[lang] ?? currentRoom?.region_name?.zh ?? "";
  const title = inQingshui
    ? (lang === "en" ? "Qingshui Town Map" : "清水镇舆图")
    : (lang === "en"
        ? `Xiaoao Jianghu World Map · ${regionTitle}`
        : `《笑傲江湖》大江湖舆图 · ${regionTitle}`);
  const legend = lang === "en" ? "Red: Current · Dashed ?: Unexplored" : "朱红：当前所在 · 虚线？：未探迷雾";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`,
    `<rect width="${svgW}" height="${svgH}" fill="#f7f1e3"/>`,
    `<rect x="12" y="12" width="${svgW - 24}" height="${svgH - 24}" fill="none" stroke="#8c7a65" stroke-width="1.5"/>`,
    `<rect x="18" y="18" width="${svgW - 36}" height="${svgH - 36}" fill="none" stroke="#c4b59d" stroke-width="1"/>`,
    `<text x="40" y="48" font-size="22" font-weight="bold" font-family="'Noto Serif SC', Georgia, serif" fill="#2b231b">${escapeXml(title)}</text>`,
    `<text x="${svgW - 40}" y="46" text-anchor="end" font-size="13" font-family="'Noto Serif SC', Georgia, serif" fill="#6b5d4d">${escapeXml(legend)}</text>`,
    ...edgeLines,
    ...nodes,
    `</svg>`,
  ].join("\n");
}

export function writeMapSvg(worldData, exploredRooms, currentRoomId, lang = "zh") {
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  const svg = renderSvgMap(worldData, exploredRooms, currentRoomId, lang);
  const tmpPath = path.join(IMAGE_DIR, `map.svg.tmp.${process.pid}.${Date.now()}`);
  fs.writeFileSync(tmpPath, svg, "utf8");
  fs.renameSync(tmpPath, MAP_SVG_PATH);
}

export function removeMapSvg() {
  if (fs.existsSync(MAP_SVG_PATH)) {
    fs.unlinkSync(MAP_SVG_PATH);
  }
}
