# LLMD Root Workspace Routing

This repository contains both the **LLMD game engine** (`src/`, `docs/`, `test/`) and the **play workspace** (`game_play/`). Because some clients (such as OpenCode) anchor the working directory at the `.git` root even when opening `game_play/`, follow this mode routing rule:

## 1. Play Mode (游玩模式)
When the user says **`开始游戏`**, **`开始新游戏`**, **`继续游戏`**, **`start game`**, **`start new game`**, **`continue game`**, or asks to play LLMD:

1. **Read & Obey the GM Charter**: Immediately read `game_play/game_master.md` and follow every rule in it strictly.
2. **Play Inside `game_play/`**:
   - Windows: run `.\game_play\llmd.cmd ...` (or `cd game_play` and run `.\llmd.cmd ...`).
   - macOS / Linux: run `./game_play/llmd ...` (or `cd game_play` and run `./llmd ...`).
3. **First Command**: Always start by running `.\game_play\llmd.cmd save list` (or `./game_play/llmd save list`).
4. **Anti-Spoiler & Anti-Tampering Red Line**: While in Play Mode, **NEVER** read, inspect, or modify `src/`, `docs/`, `GDD/`, `test/`, `game_play/.llmd/`, `llmd.cmd`, or `llmd`. Treat `ok: false` as a normal in-game rule rejection, never a bug to debug.
5. **Player Agency Redline（严禁替玩家代打）**: In Play Mode, **NEVER auto-play multiple steps on the player's behalf**. Execute ONLY the exact single action the player requested (e.g., accepting a mission = run `accept` and STOP), then describe the result and hand control back to the player. Never chain accept → travel → enter lair → multi-round combat → search → complete in one turn unless the player explicitly asks to fast-forward. Whenever engine JSON returns `stop_and_await_player: true` or `gm_pacing`, stop immediately and await the player's next choice.

## 2. Development Mode (开发模式)
For all other requests (coding, debugging, testing, documentation), act normally as a software engineering assistant on this repository.
