# LLMD (Large Language Model Dungeon)

> 📖 **Full Manuals / 完整文档**: [English Manual (README.en.md)](./README.en.md) · [中文完整手册 (README.zh.md)](./README.zh.md)

**LLMD — Xiaoao Jianghu Grand World Edition** is a single-player Wuxia text RPG powered by **your own AI Coding Agent** (OpenCode, Claude Code, Codex, Antigravity, Cursor, etc.) as the Game Master, backed by a **zero-dependency deterministic Node.js CLI kernel** (16 regions, 108 locations (+ dynamic DM roadside sandboxes), 47 NPCs, 82 five-tier martial arts, 11 joinable sects, 4 town dojos, dynamic mortal lifespan, autonomous Jianghu world endings, and multi-save persistence)—zero LLM API keys required.

**LLMD（《笑傲江湖》大世界版）** 是一款 **自带 AI Agent（BYO-Agent）** 的单机武侠文字 RPG。无需配置 LLM API Key——直接用你手头的 **OpenCode、Claude Code、Codex、Antigravity、Cursor** 等 AI Coding Agent 作为 Game Master（说书人），搭配**零外部依赖的确定性本地内核**（16 大区域、108 间箱庭房间（外加 DM 可随时创建的半路临时箱庭）、47 名 NPC、82 门五阶武学、4 座小镇武馆、11 大可拜入江湖门派、动态凡人寿元与离屏江湖自动演进结局），体验经典文字 MUD《北大侠客行》式的武学成长与高自由度江湖沙盒。

---

## ⚡ Play in 60 Seconds / 三步快速开玩

### Step 1: Prerequisites / 准备环境
- Install **Node.js** (LTS recommended, `>= 20.0.0`). / 安装 **Node.js**（推荐 LTS，需 `>= 20.0.0`）。
- On macOS / Linux, make the CLI script executable on first setup: / macOS / Linux 用户首次运行请赋予脚本执行权限：
  ```bash
  chmod +x game_play/llmd
  ```

### Step 2: Open ONLY `game_play/` / 只打开 `game_play/` 目录
Open **ONLY** the `LLMD/game_play/` subfolder as your workspace in your AI Coding Agent (⚠️ **never** open the root `LLMD/` folder—this keeps gameplay spoiler-free and 100% sandbox-safe).

在你的 AI Coding Agent 中，**只将工作区打开到 `LLMD/game_play/` 子目录**（⚠️ **切勿**打开整个 `LLMD/` 根目录，这样既能彻底防剧透，又能确保所有存档读写都在工作区内，不触发沙箱越界拦截）。

### Step 3: Start Playing / 发送开局口令
- **Auto-load clients** (OpenCode, Claude Code, Codex, Gemini, etc.): Simply send **`Start game`** or **`开始游戏`**.  
  **支持自动加载的客户端**：直接发送 **`Start game`** 或 **`开始游戏`**。
- **Fallback prompt** (if your client does not auto-load `game_master.md`):  
  **手动兜底口令**（若客户端未自动进入 GM 状态）：
  > Please read `game_master.md` first and start the game.  
  > 请先阅读 `game_master.md` 并开始游戏

> 💡 **Smooth Play Tip / 免弹窗沉浸推荐**: Add only this single command prefix to your Agent's **auto-approve allowlist** (never grant unrestricted shell access): / 在 Agent 设置中仅将以下单条命令前缀加入**自动批准白名单**（不要放行通用 Shell）：  
> - Windows: `.\llmd.cmd`  
> - macOS / Linux: `./llmd`

---

## 🥋 How to Play (Natural Language!) / 玩家自然语言上手指南

No need to memorize CLI commands—just talk to the GM naturally in English or Chinese!  
不需要背任何指令——直接用自然语言跟 GM 对话即可：

| What You Want to Do / 你想做什么 | Just Tell the GM (English / 中文) |
| :--- | :--- |
| **Create Character & Lifespan** (起名、配点与年岁) | *"Name me Shen Lang, age 20, balanced attributes."*<br>「我叫沈浪，二十岁，臂力22、悟性18、根骨24、身法16」（凡人每局随机生成 70–100 岁寿元，亦可直接选「默认/随机」） |
| **Explore, Map & Cross-City Travel** (走动、舆图与跨城出行) | *"Go west." / "Show me the map." / "Take a carriage to Luoyang."*<br>「往西走看看」「打开江湖舆图」「击败破庙强盗后，雇马车/骑马/乘船去洛阳或华山」 |
| **Dojos, Sects & Secret Arts** (武馆、门派与请教绝学) | *"Join Huashan Sect." / "Ask Linghu Chong about Swordplay."*<br>「在振远武馆或城内四家武馆拜师学艺」「去华山拜入华山派」「刷高大侠好感后一次性请教独门绝学」 |
| **Cultivate, Long Seclusion & Rest** (修炼、长闭关与歇息) | *"Practice Azure Cloud Swordplay." / "Meditate in seclusion for 50 years." / "Rest at the inn."*<br>「练习青云剑法」「闭关打坐三天 / 半年 / 一口气打坐五十年」「去客栈花三两睡一觉」 |
| **Teach Martial Arts to NPCs** (向 NPC 授艺) | *"Teach my learned Azure Cloud Swordplay to Granny Zhang or a young disciple."*<br>「把我学会的凡间武功传授给指定 NPC」（达到好感与悟性门槛即可授艺，对方实力也会随之成长） |
| **Errands, Combat, Outsmarting & World Endings** (跑腿、战斗、智取与世变结局) | *"Ask Granny Zhang for errands." / "Ambush the One-Eyed Bandit." / "Advance the Jianghu timeline."*<br>「找街坊接跑腿活儿」「观察破庙油灯和横梁偷袭独眼刀客」「放任江湖自行演进触发世变结局，听 GM 讲后日谈」 |
| **Hidden Easter Egg: Shushan Sword Immortal** (隐藏彩蛋：蜀山剑仙) | *"Create Chu Changsheng from Shushan Emei (`楚长生` / `蜀山峨嵋`)."*<br>「姓名填『楚长生』、出身选『蜀山峨嵋/蜀山峨眉』」：不老辟谷、属性为 `—`、全凡间武学零门槛、真顶格御剑道法、单体天眼灵觉、可施展剑仙壮举，且**每月可在静室/客栈/无人野外耗时 3 天炼丹一次**，随机炼成五种仙丹自用或赠予 NPC（NPC 会自主决定吞服获益或珍藏转赠心上人） |
| **Saves & Reset** (快照与重开) | *"Make a snapshot save before the fight." / "Reset my save at the crooked tree."*<br>「帮我备份一个叫战前存档的快照」「在古井歪脖子树下挂剑归隐重开」 |
| **Switch Language** (中英切换) | **`Switch to English`** / **`切回中文`** *(stored independently per save slot / 按存档独立保存)* |

---

## 🗺️ World Overview / 江湖舆图概览

### Starter Hub: Qingshui Town / 起手之地：清水镇（9 处地点）
Your journey begins in Qingshui Town / 故事从清水镇的 9 处地点展开：
- **Humble Cottage (`寒舍`)**: Your starting refuge and defeat-rescue spot; safe for *Biguan* meditation, alchemy, and free naps. / 出生点与重伤获救归处，可安全闭关打坐、炼丹、免费小憩。
- **4 Town Martial Halls (`城内四家武馆`)**: Start at **Zhenyuan Martial Hall (`振远武馆`)** with **Instructor Lin (`林教头`)**, plus three more town dojos (**Qingfeng Sword Hall / Tiequan Boxing Hall / Jiuyin Footwork Courtyard**) to build early fundamentals, spar daily, and buy starter weapons. / 除林教头坐镇的振远武馆外，镇内另有青风剑馆、铁拳武馆、飞燕身法场共四家武馆可供打基础与每日切磋。
- **Yuelai Inn (`悦来客栈`)**: Pay 3 *taels* for a full restore, buy **Travel Rations**, refill your flask, take the well-water errand, or rent a quiet room for alchemy. / 花 3 两银子全状态回满、买干粮、灌水、接打水微任务，或歇宿炼丹。
- **Huichun Apothecary (`回春药铺`)**: Buy **Jinchuang Healing Powder** (20% off at affinity ≥10) or take herb-delivery errands. / 买金创药（好感 ≥10 享 8 折）、接送药微任务。
- **Old Willow Alley (`老柳巷`) & East Village Well (`镇东古井`)**: Visit **Granny Zhang (`张阿婆`)**; refill your flask for free at the well, or reset your journey at the **crooked tree (`歪脖子树`)**. / 街坊张阿婆所在；古井可免费灌水，井旁歪脖子树可“挂剑归隐”重开。
- **West Post Road (`城西官道`) & Ruined Temple (`城郊破庙`)**: Train against the **Street Ruffian (`泼皮无赖`)** on the road, then defeat or outsmart the **One-Eyed Saber Bandit (`独眼刀客`)** to unlock the wider Jianghu! / 官道可刷泼皮无赖练手；击败或智取破庙中的独眼刀客，即可打通出镇官道、踏入广阔江湖。

### The Wider Xiaoao Jianghu World / 广阔《笑傲江湖》大世界
- **16 Regions & 108 Locations (`16 区域 · 108 间箱庭房间`)**: Travel across **Luoyang**, **Huashan**, **Songshan**, **Taishan**, **North & South Hengshan**, **Fuzhou**, **Wudang**, **Shaolin**, **Wuyi / Meizhuang**, **Black Wood Cliff (`黑木崖`)**, and more using **4 travel modes (`walk` / `carriage` / `horse` / `boat`)**.
- **47 NPCs & 11 Joinable Sects (`47 位人物 · 11 大门派`)**: Converse with 25 deep canon personalities and join 11 sects across orthodox, unorthodox, and hidden lineages, mastering **82 five-tier (T1–T5) martial arts**.
- **Living World & Autonomous Endings (`活着的江湖与世变结局`)**: A 9-node relational story graph (`story_db`) tracks regional turmoil, alliances, and time passage. Whether you intervene actively or seclude yourself for decades, the Jianghu continues evolving toward distinct world endings (Sun-Moon unification, Five Mountains unification, a 30-year fractured stalemate, or a catastrophic Sunflower crisis)—plus a late-game **Imperial Palace (`皇宫大内`)** finale unlocked only after conquering the Jianghu climax!

---

## 🆕 Recent Updates / 近期更新亮点（v0.6.0）

- **14-Region Full Sandbox Expansion (`30 → 108 Rooms`) / 14 处大世界目的地全面扩建为多房间箱庭（30 房 → 108 房）**：Every post-Qingshui destination (Fuzhou, Hengyang, Huashan, Luoyang, Shaolin, Songshan, Meizhuang, Black Wood Cliff, Wudang, Junshan, Wuduling, N. Hengshan, Taishan, Qingcheng) now features 6–9 interconnected rooms with town facilities and *Xiaoao Jianghu* canon landmarks, rendered dynamically in regional ASCII & SVG maps.
- **Canon NPC Placement & New Villain (`46 → 47 NPCs`) / 原著人物精准归位并新增木高峰**：Relocated 6 major canon characters into their authentic rooms (Qu Yang, Fangsheng, Zuo Lengchan, Fei Bin, Ren Woxing, Dongfang Bubai) with full Day 60 / Day 90 / Day 105 dynamic relocation support, and added combat-ready **Mu Gaofeng (`木高峰`)** in Hengyang.
- **Spoiler-Free Secret Landmarks / 隐秘武学圣地门禁与防剧透**：**Repentance Cliff Secret Cave & Feng Qingyang** (`思过崖秘洞 / 风清扬`) and **Xiangyang Lane Old House** (`向阳巷老宅`) remain hidden with zero DM spoilers until unlocked via quiet searching (`look --search`), drinking with high-affinity Linghu Chong on Repentance Cliff, or Fuzhou/Hengyang canon rescue paths.
- **Full *Xiaoao Jianghu* Canon Hard Hooks / 《笑傲江湖》全本核心剧情硬钩子**：Added 9 canon hard hooks and cross-arc ripples covering **Huiyan Pavilion Yilin rescue**, **Hengyang Lin Pingzhi rescue**, **Day 105 Linghu Chong Repentance Cliff penance**, **Luoyang Green Bamboo Lane Qin bond**, **Plum Manor Ren Woxing jailbreak**, **Shaolin Temple siege & Three Duels**, **Northern Hengshan Abbess Dingxian entrustment**, and **Black Wood Cliff joint assault on Dongfang Bubai**.
- **DM Dynamic Temporary Roadside Sandboxes (`story scene`) / DM 半路临时箱庭权限**：DMs can spin up multi-room temporary sandboxes on the fly (`story scene create|list|enter|close`, supporting 3-room roadside presets or up to 12 custom JSON rooms) for on-the-road canon scenes like Yaowang Temple or Wubagang, with full map rendering, NPC relocation, `go leave` exit, and clean teardown.
- **DM Canon Playbook (`game_play/xiaoao_canon_playbook.md`) / 《笑傲江湖》十幕剧情编年与分叉手账**：A concise, spoiler-safe 10-act DM knowledge-base companion coupled into `game_master.md` and workspace entrypoints, mapping canon beats, roadside `story scene` anchors, IF branches, and hard hooks.

---

## 🛠️ Windows PowerShell 5.1 UTF-8 Tip / 中文乱码提示

If you see garbled Chinese characters in legacy Windows PowerShell 5.1, use **PowerShell 7 (`pwsh`)** or run these two lines first:  
若在 Windows 11 自带的旧版 PowerShell 5.1 中遇到中文输出或管道传参乱码，建议改用 **PowerShell 7 (`pwsh`)**，或在运行前先执行：
```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
```

---

## 📚 Further Reading / 进阶文档

- Full Manuals (Config, CLI Allowlist, Multi-Save Details) / 详细配置与完整说明：[English Manual (README.en.md)](./README.en.md) · [中文完整手册 (README.zh.md)](./README.zh.md)
- Xiaoao Jianghu Expansion Architecture & Checklist / 《笑傲江湖》大世界扩展总纲：[mud.md](./mud.md)
- Release History / 版本记录：[CHANGELOG.md](./CHANGELOG.md)
- Design & Protocol Specs / 设计与协议规范：[GDD.md](./docs/GDD.md) · [TECH_SPEC.md](./docs/TECH_SPEC.md) · [CONTENT.md](./docs/CONTENT.md)
