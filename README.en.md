# LLMD (Large Language Model Dungeon)

> Canonical source: [README.zh.md](./README.zh.md) (Chinese) · [Player Quick Start (README.md)](./README.md)

**LLMD — Xiaoao Jianghu Grand World Edition** is a single-player Wuxia text RPG built on a **BYO-Agent (Bring Your Own AI Agent) + Zero-Dependency Deterministic CLI Kernel** architecture. It brings the disciplined martial arts progression and restrained Jianghu atmosphere of classic Chinese MUDs (PKUXKX) into a lightweight local setup, powered by LLMs for natural-language freedom, long-term memory, autonomous off-screen world evolution, and seamless bilingual play.

- **Deterministic Kernel (`src/` + `game_play/.llmd/`)**: Zero external dependencies. Governs **22 CLI subcommands**, the **16-region / 108-room sandbox topology (+ DM temporary roadside scenes)**, **47 NPCs (25 with canon novel personas)**, **82 five-tier martial arts**, **38 standard items + 5 Shushan elixirs**, **4 town martial halls & 11 joinable sects**, **4 cross-city travel modes**, a **9-node relational story graph (`story_db.json`)**, **mortal lifespan & autonomous world endings**, daily micro-quests, virtual time, segmented combat, dice checks, and multi-save persistence as the single physical source of truth.
- **AI Agent (`game_play/`)**: Reuses your existing Coding Agent (Codex, Claude Code, Antigravity, WorkBuddy, Cursor, OpenCode, etc.) as the Game Master.

---

## Quick Start

### 1. Requirements
- Node.js (LTS recommended, `>=20.0.0`)
- Any AI Coding Agent client capable of running local CLI commands
- Cross-platform entrypoints: `.\llmd.cmd` on Windows (PowerShell & cmd.exe), `./llmd` on macOS/Linux (run `chmod +x game_play/llmd` if needed)
- **Windows UTF-8 Tip**: PowerShell 7 (`pwsh`) is recommended. If Chinese JSON output or piped `--stdin` appears garbled in legacy Windows PowerShell 5.1, run `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8` beforehand.

### 2. Launching the Game (Workspace Isolation & Sandbox-Friendly Layout)
**Open ONLY the `LLMD/game_play/` subfolder**—never the root `LLMD/` directory. All saves and config live inside `game_play/.llmd/`, staying 100% inside the workspace sandbox with zero out-of-workspace write prompts.

1. Open `LLMD/game_play/` as your workspace in your AI Coding Agent.
2. **Clients supporting `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`**: Send **Start game** (or **开始游戏**). The Agent loads the charter automatically and guides you into the Jianghu.
3. **Fallback prompt**: If your client does not auto-load entry files, start with:
   > Please read `game_master.md` first and start the game.

### 3. Smooth Play: Auto-Approve `llmd` in Your Agent Allowlist (Recommended)
To avoid approval popups on every turn, allowlist only the game CLI prefix in your Agent client:
- Windows: `.\llmd.cmd`
- macOS / Linux: `./llmd`
- Never grant unrestricted shell auto-approval.

---

## Core Systems & Xiaoao Jianghu Grand World Highlights

1. **Grand World Topology & Cross-City Travel**
   - Begin in the **9-location Qingshui Town** starter hub. Defeating or outsmarting the **One-Eyed Saber Bandit (`独眼刀客`)** in the Ruined Temple unlocks the outer world across **16 regions and 108 rooms** (Luoyang, Huashan, Songshan, Taishan, North & South Hengshan, Fuzhou, Wudang, Shaolin, Wuyi/Meizhuang, Black Wood Cliff, and the late-game Imperial Palace).
   - Travel between regions using **4 travel modes** (`walk`, `carriage`, `horse`, `boat`), with dynamic `map.svg` and `ascii_map` redraws.
2. **Five-Tier Martial Arts, 11 Sects & Teaching NPCs**
   - Features **82 T1–T5 martial arts** (base skill cap `60`, reaching up to effective `108` with T5 tier bonuses), **4 town martial halls**, **11 joinable sects (`sect`)**, and high-affinity one-shot consultation of top-tier masters.
   - **Teach Mortal Martial Arts (`talk <npc_id> teach <skill_id>`)**: Pass on any learned mortal martial art to eligible NPCs once affinity and comprehension thresholds are met; the NPC records it under `learned_skills` and gains real combat power.
3. **Dynamic Mortal Lifespan**
   - Mortal characters can specify a starting age (`--age 16-95`, default `18`) and receive a per-save randomized hidden lifespan ceiling (`lifespan_max`) between **70 and 100 years**.
   - Starting at age **70**, each elapsed month rolls a mortality chance; reaching `lifespan_max` or age **100** (extended only by Hunyuan Elixirs) automatically triggers a natural-passing ending (`mortal_lifespan_end`).
4. **Long-Term Seclusion, Autonomous Jianghu Evolution & Epilogue Lock**
   - Supports multi-day, multi-month, and multi-year seclusion (`train meditate --days|--months|--years`, e.g., `train meditate --years 50`).
   - Even if the protagonist sits out every conflict, the kernel advances the 9-node Jianghu story graph off-screen along autonomous trajectories toward **4 non-player world endings**: Sun-Moon Sect Unification (`sunmoon_unified`), Five Mountains Alliance Unification (`wuyue_unified`), 30-Year Fractured Stalemate (`jianghu_fractured_30y`), or Sunflower Ancestor Apocalypse (`kuihua_apocalypse`). The GM can also override the trajectory or ending anytime via `story ending`.
   - Once any world ending triggers (`player_finale_victory`, `mortal_lifespan_end`, or any autonomous ending), further timeline progression locks (`game_ended: true`) so the GM can summarize the state of the world and deliver a freeform epilogue.
5. **Hidden Easter Egg: Shushan Sword Immortal (Power Fantasy & Monthly Alchemy)**
   - Triggered at character creation with name **`楚长生`** and origin **`蜀山峨嵋`** (or **`蜀山峨眉`**).
   - **Immortal Body & True World Ceiling**: Displays `9999` HP/Neili and `—` for innate attributes & food/water (ageless, exempt from hunger and mortal lifespan); **zero thresholds on all mortal martial arts** (bypasses attribute prerequisites and exp/base skill caps); flying sword (`yujian`) and Daoist spells (`dao`) are calibrated to the expanded world ceiling (`108` effective/jiali, `34` flying sword ATK, up to `2.5x` burst and `2` busy rounds).
   - **Single-Target Heavenly Eye & Sword Immortal Feats**: `exert tianyan <npc_id>` requires a specific target and inspects their stats/martial arts (equivalent to viewing `status`) without spoiling the full map or endgame boss; `check --skill yujian|dao` explicitly permits reasonable Sword Immortal narrative feats.
   - **Monthly Alchemy & Autonomous NPC Pill Choices**: Once per calendar month, in an inn, cottage, residence, or undisturbed wilderness, spend 3 days via `train alchemy` to brew a random elixir from **5 pills**: **Qianyuan Pill** (permanent potential & exp), **Longhu Pill** (permanent `+5..+10` max jiali cap), **Qingxin Pill** (clears all debuffs like poison/qi deviation), **Hunyuan Pill** (`+10` years lifespan, effective on mortals too), and **Huisheng Pill** (full HP & Neili restore). Elixirs can be used personally or gifted to NPCs (`talk <npc> give`) for massive affinity (`+32..+40`), where NPCs autonomously decide whether to consume the elixir immediately or treasure it as a keepsake to re-gift later to someone they cherish.

---

## Switching Languages (Chinese / English)

- Chinese (`zh`) is the default; language preference is stored per save slot (`meta.json`).
- **Start in English**: Converse in English when creating a new save, or ask for an English slot.
- **Switch anytime mid-game**: Tell the GM **Switch to English** or **切回中文** to update the active save and redraw `map.svg` / `ascii_map`.

---

## Configuration (`game_play/.llmd/config.json`)

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `default_language` | `"zh"` / `"en"` | `"zh"` | Default language for newly created save slots. |
| `enable_improvise_check` | `boolean` | `true` | Enables TRPG checks and tactical outsmarting (`check`). |
| `enable_sandbox_effects` | `boolean` | `true` | Allows capped rewards/penalties (`event-effect`); disabling preserves tactical Boss outsmarting. |
| `sandbox_daily_caps.max_silver_gain` | `number` | `100` | Max silver (*taels*) awarded per virtual day via sandbox events. |
| `sandbox_daily_caps.max_silver_loss` | `number` | `100` | Max silver (*taels*) deducted per virtual day via sandbox events. |
| `sandbox_daily_caps.max_hp_change` | `number` | `150` | Max cumulative absolute HP change per virtual day via sandbox events. |
| `sandbox_daily_caps.max_neili_change` | `number` | `120` | Max cumulative absolute Neili change per virtual day via sandbox events. |
| `sandbox_daily_caps.max_affinity_change` | `number` | `60` | Max cumulative absolute affinity shift per NPC per virtual day. |
| `memory_limit_per_entity` | `number` | `10` | Max regular chronicle entries per entity (FIFO eviction). |
| `max_pinned_memories_per_entity` | `number` | `4` | Max pinned (`--pin`) entries per entity exempt from FIFO eviction. |
| `gm_hint_interval` | `number` | `8` | Injects a one-line `gm_hint` every N turns to prevent charter drift. |
| `debug_mode` | `boolean` | `false` | Appends dice rolls/formulas to JSON and enables `--seed <n>` reproducibility. |

### Recommended Presets
- **Open Sandbox Mode (Default)**: `enable_improvise_check: true` + `enable_sandbox_effects: true`.
- **Strict Rules Mode**: `enable_sandbox_effects: false` (keeping `enable_improvise_check: true` preserves Boss outsmarting).

---

## Multi-Save Management & Directory Overview

```
LLMD/
├── README.md                         # Bilingual player quick start
├── README.zh.md / README.en.md       # Full Chinese & English manuals
├── mud.md                            # Xiaoao Jianghu Grand World checklist & architecture
├── CHANGELOG.md                      # Version history
├── docs/                             # Split GDD, Tech Spec, and Content docs
│   ├── GDD.md
│   ├── TECH_SPEC.md
│   └── CONTENT.md
├── src/                              # Kernel source (shushan.js, sects.js, story_db.js, src/data/, etc.)
├── test/                             # 68 automated tests (node --test test/*.test.js)
└── game_play/                        # Play workspace (the only folder opened by the Agent)
    ├── AGENTS.md / CLAUDE.md / GEMINI.md
    ├── game_master.md                # Core GM charter
    ├── llmd.cmd / llmd               # Cross-platform CLI entrypoints
    ├── image/                        # Dynamic map.svg
    └── .llmd/                        # Self-contained config, saves/ (incl. story_db.json), and backups/
```

- **Auto-Save**: Every state-changing action saves automatically (including `story_db.json` and world timeline state).
- **Manual Snapshots (SL)**: Ask the GM to snapshot your save via `save copy` before major fights, long seclusions, or branching story choices.
- **In-Place Reset & Auto-Backup**: Before executing `save reset` (at the crooked tree by the East Village Well) or `save delete`, the kernel silently backs up the slot to `game_play/.llmd/backups/`. `save reset` also resets `story_db.json` and re-rolls mortal lifespan (preserving Sword Immortal status if active).
- **Developer Test Suite**: Run `node --test test/*.test.js` from the repository root to verify all 68 automated kernel tests.
