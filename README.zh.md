# LLMD (Large Language Model Dungeon)

> [English Version](./README.en.md) · [双语快速上手 (README.md)](./README.md)

**LLMD（《笑傲江湖》大世界版）** 是一款采用 **BYO-Agent（自带现成 AI Agent 作为运行时）+ 零依赖确定性 CLI 内核** 架构的单机武侠文字 RPG。它以极简工程复现经典文字 MUD《北大侠客行》的武学养成与克制江湖体感，并借助大语言模型提供高自由度沙盒交互、长线记忆、离屏世界演进与中英双语体验。

- **确定性内核（`src/` + `game_play/.llmd/`）**：零外部依赖，通过 **22 条 CLI 子命令** 掌管 **16 区域 108 房间箱庭大世界拓扑（支持 DM 临时箱庭）**、**47 名 NPC（含 25 位原著深度人设）**、**82 门 5 阶武学**、**38 种常规武器道具 + 5 种蜀山仙丹**、**4 座小镇武馆与 11 大可拜入门派**、**4 种跨城出行方式**、**9 节点关系型剧情图谱（`story_db.json`）**、**凡人寿元与离屏江湖自动推演结局**、日常微任务、分段战斗、骰子检定与多存档持久化，是世界的唯一物理真理。
- **AI Agent（`game_play/`）**：复用你手头的 Coding Agent（Codex、Claude Code、Antigravity、WorkBuddy、Cursor、OpenCode 等）担任 Game Master。

---

## 快速开始

### 1. 环境要求
- Node.js（推荐 LTS 版本，需 `>=20.0.0`）
- 任意一款支持本地终端工具调用的 AI Coding Agent 客户端
- 跨平台入口：Windows（PowerShell / cmd.exe）统一使用 `.\llmd.cmd`，macOS/Linux 使用 `./llmd`（首次运行请执行 `chmod +x game_play/llmd`）
- **Windows 编码建议**：优先使用 PowerShell 7（`pwsh`）；若在旧版 Windows PowerShell 5.1 中出现中文 JSON 乱码或管道传参变 `?`，请预先执行 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8`。

### 2. 启动游玩（重要：工作区隔离与自包含）
**游玩时请只打开 `LLMD/game_play/` 子目录**，不要打开整个 `LLMD/` 项目根目录。所有存档与配置均收敛在 `game_play/.llmd/` 内，完全兼容主流 Agent 的工作区写入沙箱，不会触发越界写入拦截。

1. 在你的 AI Coding Agent 客户端中打开工作区：`LLMD/game_play/`。
2. **自动加载客户端**（支持 `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` 规范）：直接发送 **"开始游戏"**（或 **`Start game`**），Agent 会自动加载规则并引导你建号踏入江湖。
3. **手动兜底方式**：若所用客户端未自动进入 GM 状态，首句发送：
   > 请先阅读 `game_master.md` 并开始游戏

### 3. 免授权打断：将 `llmd` 加入自动批准白名单（推荐）
多数 Coding Agent 每次执行终端命令默认弹窗审批。为获得流畅的跑团沉浸感，建议在客户端设置中将当前工作区的命令前缀加入自动批准白名单：
- Windows：允许前缀 `.\llmd.cmd`
- macOS / Linux：允许前缀 `./llmd`
- 仅放行此单一入口，切勿放行通用 Shell 权限。

---

## 核心玩法与《笑傲江湖》大世界特性

1. **世界版图与跨城出行**
   - 从 **清水镇 9 处起点** 出发，击败或智取城郊破庙 `独眼刀客` 后解锁出镇，畅游涵盖洛阳、华山、嵩山、泰山、南北恒/衡山、福州、武当、少林、梅庄、黑木崖乃至终局皇宫大内的 **16 大区域、108 间箱庭房间**。
   - 支持 **`walk`（徒步）/ `carriage`（马车）/ `horse`（骑马）/ `boat`（乘船）** 四种跨城出行方式，并实时重绘动态 `map.svg` 与 `ascii_map`。
2. **五阶武学、门派晋升与向 NPC 授艺**
   - 收录 **82 门 T1–T5 五阶武学**（基础技能上限 60 级，叠加 T5 阶位加成与顶格内功等效最高可达 `108`），包含 **4 座小镇武馆** 与 **11 大可拜入门派（`sect`）**，并支持高好感向宗师一次性请教绝学。
   - 支持 **向指定 NPC 传授已学会的凡间武艺**（`talk <npc_id> teach <skill_id>`）：达到好感与悟性门槛后即可授艺，受艺 NPC 会将其记入 `learned_skills` 并在实战中获得实质战力加成。
3. **凡人寿元系统**
   - 凡人角色建号可指定初始年龄（`--age 16-95`，默认 `18` 岁），每局在 **70–100 岁**间动态随机生成隐藏寿元上限（`lifespan_max`）。
   - 年满 **70 岁**起每次跨月均会按概率触发老去检定；一旦达到 `lifespan_max` 或年满 **100 岁**（加上混元丹额外增寿上限后封顶），将自动触发寿终正寝结局（`mortal_lifespan_end`）。
4. **长闭关、离屏江湖自动推演与结局后日谈**
   - 支持按日/月/年进行长闭关（`train meditate --days|--months|--years`，例如一口气闭关打坐 50 年 `train meditate --years 50`）。
   - 即使主角全程不参与主线，内核也会随虚拟时间推进在幕后自动演进 9 节点江湖态势，并按时间线里程碑触发四大非玩家世界结局：**日月神教一统江湖（`sunmoon_unified`）**、**五岳剑派一统江湖（`wuyue_unified`）**、**三十年后仍一盘散沙（`jianghu_fractured_30y`）**、**正派围剿东方不败触发葵花老祖灭世（`kuihua_apocalypse`）**；同时保留 DM 通过 `story ending` 随时覆写路线与结局的叙事弹性。
   - 任一结局（含击败终局 Boss 触发的 `player_finale_victory` 或寿终正寝 `mortal_lifespan_end`）触发后，内核进入**结局锁定状态（`game_ended: true`）**，防止无限推演失控，由 DM 总结天下大势并自由发挥后日谈收束本局。
5. **蜀山剑仙隐藏彩蛋（无双体验与月度炼丹）**
   - 建号姓名填 **「楚长生」** 且出身填 **「蜀山峨嵋」** 或 **「蜀山峨眉」** 即可激活。
   - **仙人之躯与真顶格神通**：气血/内力呈 `9999`，先天属性与饮食状态呈 `—`（辟谷免饮食、不老无凡人寿元限制）；**无视任何凡间武学门槛**（无先天属性要求，亦不因修为/基础技能等级卡练习上限）；专属飞剑与道法按大世界真顶格校准（等效 `108` 级 / 加力上限 `108` / 飞剑基础攻 `34` / 道法至多 `2.5x` 爆发与 `2` 回合定身）。
   - **天眼灵觉与剑仙壮举**：`exert tianyan <npc_id>` 必须指定单一目标，用于洞穿其五维、潜力、阅历与武学（相当于远观目标 `status`），绝不提前透视全图或终局人物；同时 `check --skill yujian|dao` 对合理“剑仙壮举”全面开放检定，并明确允许 DM 叙事配合。
   - **每月一次炼丹与 NPC 自主抉择**：剑仙在客栈、寒舍、临时居所或无人打搅的野外，每月可消耗 3 天执行 `train alchemy`，随机炼得 **乾元丹（永久+潜能与资历）**、**龙虎丹（永久+5–10 加力上限）**、**清心丹（清除中毒/走火入魔等全部负面状态）**、**混元丹（+10 年寿元，对凡人亦生效）**、**回生丹（立刻补满气血与内力）** 之一；既可自用，也可赠予 NPC 换取极大量好感（`+32~+40`），获赠 NPC 会依据自身伤病、修炼瓶颈与羁绊自主选择当场吞服获益，或珍藏为贴身宝物并择机转赠心念之人。

---

## 中英文切换

- 默认使用**中文**，语言设置按存档独立保存（中文档与英文档互不干扰）。
- **开局指定语言**：新档时直接用英文对话，或要求创建英文存档。
- **局内随时切换**：随时对 GM 说 **"Switch to English"** 或 **"切回中文"**，内核即刻更新存档并重绘 `map.svg` 与 `ascii_map`。

---

## 全局配置说明（`game_play/.llmd/config.json`）

| 配置项 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `default_language` | `"zh"` / `"en"` | `"zh"` | 新建存档时的默认游玩语言。 |
| `enable_improvise_check` | `boolean` | `true` | 是否开启通用检定与战术智取（`check`）；关闭时 Boss 智取路径同步关闭。 |
| `enable_sandbox_effects` | `boolean` | `true` | 是否允许 AI 通过 `event-effect` 为即兴支线写回受限奖惩（关闭不影响智取 Boss）。 |
| `sandbox_daily_caps.max_silver_gain` | `number` | `100` | 单日沙盒支线单向增加银两上限。 |
| `sandbox_daily_caps.max_silver_loss` | `number` | `100` | 单日沙盒支线单向扣除银两上限。 |
| `sandbox_daily_caps.max_hp_change` | `number` | `150` | 单日沙盒支线气血变动**累计绝对值**上限。 |
| `sandbox_daily_caps.max_neili_change` | `number` | `120` | 单日沙盒支线内力变动**累计绝对值**上限。 |
| `sandbox_daily_caps.max_affinity_change` | `number` | `60` | 单日对**单个 NPC** 好感度变动**累计绝对值**上限。 |
| `memory_limit_per_entity` | `number` | `10` | 单实体保留的普通近期纪事条数（FIFO 淘汰）。 |
| `max_pinned_memories_per_entity` | `number` | `4` | 单实体允许置顶（`--pin`）且免于淘汰的核心纪事条数。 |
| `gm_hint_interval` | `number` | `8` | 长会话每隔 N 次调用注入一次 `gm_hint` 防止宪章漂移。 |
| `debug_mode` | `boolean` | `false` | 开启后返回掷骰与公式明细，并支持 `--seed <n>` 复现调试。 |

### 推荐配置组合
- **自由沙盒模式（默认）**：`enable_improvise_check: true` + `enable_sandbox_effects: true`。
- **硬核纯数值模式**：`enable_sandbox_effects: false`（保留 `enable_improvise_check: true` 仍可智取 Boss，双关则退回纯硬刚）。

---

## 多存档管理与目录说明

```
LLMD/
├── README.md                         # 中英双语玩家快速上手
├── README.zh.md / README.en.md       # 中英文完整手册
├── mud.md                            # 《笑傲江湖》大世界扩展设计总纲与复核清单
├── CHANGELOG.md                      # 版本演进记录
├── docs/                             # 完整设计、技术协议与内容数据文档
│   ├── GDD.md
│   ├── TECH_SPEC.md
│   └── CONTENT.md
├── src/                              # 确定性内核源码（含 shushan.js、sects.js、story_db.js 与 src/data/）
├── test/                             # 68 项自动化测试（node --test test/*.test.js）
└── game_play/                        # 游玩工作区（唯一允许 Agent 打开的目录）
    ├── AGENTS.md / CLAUDE.md / GEMINI.md
    ├── game_master.md                # 核心 GM 宪章
    ├── llmd.cmd / llmd               # 跨平台 CLI 入口
    ├── image/                        # 动态 map.svg
    └── .llmd/                        # 自包含配置、多存档（含 story_db.json）与自动备份（saves/ & backups/）
```

- **自动存档**：所有状态变更命令均实时写回当前存档（含 `story_db.json` 与世界时间线进度）。
- **手动快照（SL 备份）**：挑战强敌、闭关数十年或尝试不同分支前，可让 GM 调用 `save copy` 备份槽位。
- **挂剑归隐重开与静默备份**：在镇东古井歪脖子树下确认 `save reset` 重开或执行 `save delete` 前，内核自动备份原档至 `game_play/.llmd/backups/`；`save reset` 会清空进度、重置 `story_db.json` 并为凡人重新掷定动态寿元（若原角色为蜀山剑仙则保留剑仙之体）。
- **开发者测试**：在根目录执行 `node --test test/*.test.js` 可运行全部 68 项内核自动化测试。
