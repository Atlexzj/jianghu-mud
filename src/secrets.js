/**
 * Visibility and access helpers for secret rooms and hidden NPCs.
 */

export function isRoomUnlocked(room, save) {
  if (!room?.requires_flag) return true;
  return Boolean(save?.world?.flags?.[room.requires_flag]);
}

export function isRoomVisible(room, save) {
  if (!room?.hidden_until_unlocked) return true;
  return isRoomUnlocked(room, save);
}

export function isNpcVisible(npcTpl, save) {
  if (!npcTpl?.requires_flag) return true;
  return Boolean(save?.world?.flags?.[npcTpl.requires_flag]);
}
