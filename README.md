# 🎯 AI 额度看板

[English](README.en.md) | 中文 | [v1.9.2 发布说明](https://github.com/YX-NAS/ai-quota-dashboard/releases/tag/v1.9.2)

macOS 14+（Apple Silicon）发布包内含已编译的桌面卡片。解压后运行 `./start-all.sh`（需要 Node.js ≥22.13）。桌面卡片右键菜单可开关游戏模式或添加游戏。

![Node](https://img.shields.io/badge/node-%E2%89%A522.13-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey)

**每天用 AI 写代码，但你可能说不清：今天烧了多少钱？智谱的 5 小时窗口还剩多少？这个月照这么用下去得花多少？**

这个看板把这些问题变成一屏数字。它蹲在你的电脑里，默默读着 ZCode、Claude Code、Codex、WorkBuddy、DeepSeek Harness 和 Antigravity IDE 的本地记录，算好每一分钱（等价成本）、盯紧每一个额度窗口——**不联网上传任何东西**。

![看板总览：当日目标成本横幅 + 今日 KPI + 工具卡片](docs/screenshots/dashboard.png)

## 它长这样

**各套餐的 5 小时 / 周额度实时进度条**——快用完会变黄变红，带重置倒计时，再也不用登各家官网查额度：

![套餐实时额度：5 小时 / 周窗口](docs/screenshots/quotas.png)

**钱花在哪**：哪个工具、哪个模型、哪天花得多——模型费用排行 + 30 天堆叠趋势 + 每日明细，一屏看全：

![模型排行、30 天趋势与每日明细](docs/screenshots/daily.png)

**所有东西都能改**：汇率、当日目标成本、月额度、模型单价、额度 API Key（脱敏回显），网页里点开设置就行：

![设置面板](docs/screenshots/settings.png)

> 📷 以上截图均为**演示数据**（`scripts/gen-demo-data.js` 一键生成），不含任何真实用量。

## ✨ 它能干什么

- 💸 **今天花了多少**：六张工具卡片，今日 / 本月 / 本周费用一目了然；订阅制工具自动折算「等价成本」，和真扣费的工具放在一起比
- ⏳ **额度还剩多少**：ChatGPT、智谱 Coding Plan、MiniMax 的 5 小时窗口和周额度实时进度条，>60% 变黄、>85% 变红，带重置倒计时
- 🧭 **一屏结论**：置顶「今日速览」直接给判断——昨日同期涨跌、全天预计（将超目标标黄）、今日主要花钱的工具及占比、额度最紧的那一家、消耗异常放大的提醒
- 📈 **照这么用下去要花多少**：月底预估按**日历天 + 当日进度**外推（跳过的周末、新装首日都不会扭曲日均）；30 天堆叠趋势图 + 每日明细（7/30/90 天 + 全部·归档切换）
- 💾 **历史不丢**：每日聚合自动沉淀进本地 SQLite 归档库（`config/history.sqlite`），工具原始日志被清理后照样能翻「全部（归档）」，最多看 10 年
- 📣 **额度预警推送**：5h 窗口 / 周窗口 / 当日目标逼近阈值时推到手机（企业微信 / ntfy / Bark / Server酱 / 通用 Webhook），带冷却防轰炸；推送内容只有百分比和倒计时，不含任何密钥
- 📊 **周报 · 月报**：一键生成七节 Markdown 报告（成本环比 / 工具榜 / 模型榜 Top5 / 预算达成率），复制即贴周会，也可下载 .md
- 🩺 **数据健康**：页面底部可展开每个采集器本轮的行数、耗时与失败原因，归档库合并天数、额度/计费/网络各远程源状态、云同步新鲜度——数据不对时先看这里，不用翻日志
- 📱 **手机也能看**：云端看板窄屏单列自适应，顶栏收窄、表格自滚动，日报周报的宽表不再撑破页面
- 📤 **数据带得走**：每日明细 / 模型费用一键导出 CSV，整份快照导出 JSON——数据属于你
- 🎯 **当日目标成本**：给每天定个 ¥200 的成本目标，横幅里看剩余预算、预计用完时间，菜单栏看百分比，用完/超支弹系统通知提醒（💸）
- 🆚 **和昨天比**：今日同期 vs 昨日同期、昨日全天，一眼看出今天烧得快不快
- 🌐 **本机网络流量监控**：60s 一次网卡计数器差分，按接入网络（WiFi 名 / 有线 / USB 网卡）分账，今日/本月/实时速率 + 每日堆叠趋势 + 可设「每日流量目标」进度条（macOS，零权限）
- 🔌 **VPN 流量包额度**：订阅地址响应头直读服务端计量（upload/download/total/expire），已用%进度条 + 剩余/到期/今日用量，快用完自动预警推送——续订前永远先知
- ☁️ **可选登录 + 云端部署**：scrypt 哈希凭据 + HttpOnly 会话 + IP 限流；域名白名单与只读归档模式让云服务器跑一份「零密钥」展示端，密钥永不离开你的电脑（[部署指南](docs/DEPLOY.md)）
- 🔌 **MCP Server**：让 ZCode / Claude Code / Codex 直接问你「这周用了多少额度」

## 🚀 30 秒上手

装好 [Node.js 22.13+](https://nodejs.org)（`node:sqlite` 无需实验旗标的最低版本），然后：

```bash
git clone https://github.com/YX-NAS/ai-quota-dashboard.git
cd ai-quota-dashboard
node server/index.js
# 打开 http://localhost:7788 ，完事。
```

零 npm 依赖，不用 `npm install`。首次启动自动生成配置模板，其他都在网页「⚙ 设置」里点。

macOS 懒人一键全套（服务 + 菜单栏 ⚡︎ + 桌面卡片）：

```bash
./start-all.sh     # 可重复执行，已启动的跳过
./stop-all.sh      # 一键全停
```

Windows 懒人一键全套（服务 + 托盘 ⚡ + 桌面卡片），双击 `start-all.cmd` 或：

```powershell
.\start-all.cmd    # 可重复执行，已启动的跳过（无需编译，系统自带 PowerShell）
.\stop-all.cmd     # 一键全停
```

开机自启（macOS）：`./scripts/install-autostart.sh` 一条命令装好 LaunchAgent——登录即自启 + 每 5 分钟自愈；卸载 `--uninstall`。（别用系统设置登录项加脚本：macOS 13+ 不会执行它）
开机自启（Windows）：`Win+R` 输入 `shell:startup`，把 `start-all.cmd` 的快捷方式放进去。

> 📖 第一次用？从装 Node.js 到预警推手机，看**图文上手手册**：[docs/USER_GUIDE.md](docs/USER_GUIDE.md)。

## 🧰 支持哪些工具

| 用量统计（读本地记录，只读） | 数据来源 |
|---|---|
| ChatGPT · Codex | Codex 会话与 cc-switch 代理日志，按来源区分等价成本与按量费用 |
| Claude Desktop | 同上，按 app_type 自动拆分 |
| Claude Code | `~/.claude/projects/**/*.jsonl` |
| ZCode | `~/.zcode/cli/db/db.sqlite` |
| WorkBuddy | `~/.workbuddy-ai/projects/**/*.jsonl` |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v4.jsonl.zstd`（zstd 多帧会话） |
| Antigravity IDE | `~/.gemini/antigravity/conversations/*.db`（共享库，会话数与生成记录数） |

Antigravity IDE 卡片可打开[官方模型及套餐可用性](https://antigravity.google/docs/models?app=antigravity-ide)，并按本地可读取的 Token 估算模型费用。

仅在「设置 → 订阅套餐」中添加 `Google AI Pro` 并保存后，网页和 Mac 桌面组件才会显示该套餐。可填写实付月费，重新打开设置后可录入官方 `/usage` 读数。退订后删除该订阅条目并保存，套餐卡和额度录入项会隐藏，Antigravity 的本地活动统计保留。

| 套餐额度（按选项核验） | 凭证从哪来 |
|---|---|
| ChatGPT（按实际返回窗口） | 自动读 `~/.codex/auth.json`，或设置里手动填 |
| 智谱 Coding Plan 团队版（5h + 周） | ZCode OAuth / WorkBuddy / ZCode 配置自动发现，或手动填 |
| MiniMax Token Plan（短时和周窗口） | `~/.workbuddy-ai/models.json` 自动发现，或手动填 |

**多账号** 在本机「管理套餐」勾选要监控的套餐。共用目录时，切换登录后刷新即可识别。启用 Plus 独立目录时，默认登录用于 Pro，Plus 使用下列命令单独登录。新建目录可在 `config.toml` 设置 `cli_auth_credentials_store = "file"`，请只允许本人读取目录。无需向看板粘贴登录文件。

```sh
mkdir -p "$HOME/.codex-plus"
chmod 700 "$HOME/.codex-plus"
CODEX_HOME="$HOME/.codex-plus" codex login
```

两个账号的 Codex 用量合并展示，同名会话只统计一次。停止监控不删除使用历史。额度接口只能确认当次读数或套餐类型，取消续费后权益可能仍然有效。套餐失效、重复登录或连续三次无法核验时请查看站内通知。

**排除按量服务商** 在本机 `config/plans.json` 的顶层添加 `"disabledBillingVendors": ["zhipu"]` 并刷新，即可停止智谱按量账号的余额查询和密钥检测。看板保留历史用量和成本汇总，也不会修改其他工具的登录。要恢复监控，从列表中移除对应名称即可。订阅额度在「管理套餐」中单独控制。

**OpenAI API · Pro 赠金** 在本机「赠金与流量」中独立显示。打开[官方 Credit grants](https://platform.openai.com/settings/organization/billing/credit-grants)，确认已选中关联订阅的组织。点「更新读数」，按对应行录入到账日、到期日和 Balance 的两个美元金额（左侧剩余、右侧总额）。首期可能按比例发放，详见[订阅赠金说明](https://developers.openai.com/api/docs/guides/chatgpt-api-credits)。

看板按本期总额减余额计算已用金额。刷新看板会重读本机采样，不会登录官方账单。剩余 ≤10%、距到期 ≤3 天或读数超过 12 小时都会提示。切换 Plus 后仍可查看这笔 Pro 赠金。记录只保存在本机配置目录的 `pro-api-credit.json`，不含登录信息。

没装的工具？零用量的卡片自动折叠成一行「未启用的工具」，查不到凭证的额度卡干脆不出现，绝不给你看假错误。

> DeepSeek Harness 的会话是**多帧 zstd**：需要系统 `zstd`（macOS `brew install zstd`）。Node ≥23.8 的内建 zlib 只能解单帧——多帧流它只读第一帧且不报错，所以采集器强制走 CLI，没装 zstd 时该卡会显示采集失败而不是悄悄少算。

每周 / 每月的账也一样清楚：内置**周报 · 月报**，一键复制七节 Markdown 报告（详见[图文手册](docs/USER_GUIDE.md)）。

## 💰 钱是怎么算的（口径很重要）

| 工具 | 口径 |
|---|---|
| Codex / Claude Desktop | 代理日志里的**实际扣费** `cost_usd`，按你设的汇率折算 |
| ZCode / WorkBuddy / Claude Code（套餐路由） | **订阅制**，展示「等价按量成本」（内置单价表 × token），页面会明确标注非实际扣费 |

单价表内置了 GLM / MiniMax / DeepSeek 常见模型（元/百万 token），可以在设置里覆盖；没收录的模型只计 token 不计钱，绝不瞎编。日期全部按北京时间切分。

## 🔌 MCP Server（彩蛋但很好用）

在任何 MCP 客户端注册一次，你的 AI 助手就能随时回答「我这周烧了多少额度」：

```bash
# Claude Code
claude mcp add --scope user ai-quota -- node /path/to/ai-quota-dashboard/mcp/mcp.js
# Codex
codex mcp add ai-quota -- node /path/to/ai-quota-dashboard/mcp/mcp.js
```

提供 `ai_usage_summary` / `ai_usage_today` / `ai_usage_tool` / `ai_usage_models` / `ai_quota_windows` / `ai_usage_report`（周月报）六个工具，也能当 CLI 直接跑：

```bash
node mcp/mcp.js today        # 今日简报
node mcp/mcp.js summary 30   # 近 30 天汇总
node mcp/mcp.js report week 1 # 上一周的周报（month 为月报，可选 offset）
```

## 🍯 macOS 菜单栏 + 桌面卡片（可选）

- **菜单栏 ⚡︎**：常驻显示今日费用 + 最紧的额度窗口，点开是全部明细，每 5 分钟自刷
- **桌面卡片**：毛玻璃小组件贴在桌面上，可收起、可拖动、位置自动记住

都在仓库里，一条命令编译（需要 macOS + Xcode 命令行工具）：

```bash
cd menubar && swiftc -O -o AIQuota.app/Contents/MacOS/AIQuota menubar.swift
cd desktop && swiftc -O -o AIQuotaWidget.app/Contents/MacOS/AIQuotaWidget desktop-widget.swift
```

应用图标（可选）：仓库自带生成器，网页 favicon（`web/favicon.png`）已内置，app 图标一条命令生成：

```bash
swift scripts/gen-icon.swift /tmp/aiquota-icon && iconutil -c icns /tmp/aiquota-icon/AppIcon.iconset -o /tmp/aiquota-icon/AppIcon.icns
# 把 AppIcon.icns 放进各 app 的 Contents/Resources/，并在 Info.plist 加 <key>CFBundleIconFile</key><string>AppIcon</string>
```

## 🪟 Windows 托盘 + 桌面卡片（可选）

`start-all.cmd` 会自动带起，无需编译（系统自带 PowerShell + WinForms），也可单独启动：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File menubar\tray.ps1     # 托盘
powershell -NoProfile -ExecutionPolicy Bypass -File desktop\widget.ps1   # 桌面卡片
```

- **托盘 ⚡**：右下角常驻图标，圆盘颜色跟随当日目标进度（绿=健康 / 橙=接近 / 红=超出），悬停看今日费用，点开是全部明细、本周合计、昨日同期与套餐 5h/周额度，每 5 分钟自刷；目标过半 / 用完弹系统通知
- **桌面卡片**：暗色霓虹小卡片贴在桌面（金额火焰渐变 + 发光进度条），可收起、可拖动、位置自动记住、右键切换置顶

## ⚙️ 配置

全部配置存在 `config/plans.json`（首次运行自动生成，已被 gitignore，模板见 [config/plans.example.json](config/plans.example.json)）。推荐直接在网页设置里改，机密字段自动脱敏。

```jsonc
{
  "usdCnyRate": 7.2,                    // 汇率
  "plans": { "zcode": { "cnyPerMonth": 598 } },  // 各工具月额度（等价 ¥）
  "priceOverrides": { "glm-5.3": { "in": 8, "out": 28, "cacheRead": 2 } },
  "quotaKeys": { "zhipu": { "token": "" } },      // 实时额度凭证，留空 = 自动发现
  "dailyGoal": { "cny": 200 },          // 当日目标成本
  "alerts": {                           // 额度预警推送（默认关闭，字段说明见手册）
    "enabled": false,
    "webhookType": "ntfy",              // wecom | ntfy | bark | serverchan | generic
    "webhookUrl": "",
    "thresholds": { "fiveHour": 85, "weekly": 85, "dailyGoalPct": 100, "vpnUsed": 90 },
    "cooldownMinutes": 60,
    "digest": { "enabled": false, "hour": 21 },   // 每日摘要（走同一通道）
    "reportPush": {                     // 周报 / 月报定时推送
      "week": { "enabled": false, "hour": 9 },
      "month": { "enabled": false, "hour": 9 }
    }
  }
}
```

## 🧪 测试

```bash
node test/run-tests.js                  # 单元测试（计价 / 聚合 / 预估 / 归档 / 预警 / 报表，99 项全绿）
python3 test/verify-against-sources.py  # 独立复算今日数据，和页面对账
```

## ❓ FAQ

**某个工具卡片没数据？**
没装这个工具，或它还没有使用记录，采集器自动跳过。可以确认下数据源路径是否存在（见上文表格）。

**macOS 上读文件失败 / 数据为空？**
八成是 macOS 隐私保护拦了。去「系统设置 → 隐私与安全性 → 完全磁盘访问权限」，把你启动服务的终端 App（或 node）加进去，重启服务。

**Windows 首次启动弹防火墙提示？**
node 首次监听端口时 Windows 会问一次「允许访问」，点允许即可（服务只监听 127.0.0.1，勾不勾「专用网络」都不影响）。托盘 / 卡片里的中文日期按北京时间切分，与网页一致。

**实时额度显示「不可用」？**
手动填的 token 过期了。去设置里清空对应 Key（回退自动发现），ChatGPT 留空时跟随 Codex 登录，切换账号后可点刷新。优先使用实时套餐，查不到时仅参考本次登录后 24 小时内的会话记录。实时请求失败时可显示 15 分钟内、尚未重置的 Codex 会话额度采样，采样不触发实时预警。订阅套餐中可分别配置 ChatGPT Plus 和 ChatGPT Pro 月费，月用量仍为本机账号合计。这些额度接口是厂商非公开端点，接口变了看板会自动降级为仅本地统计，用量和成本不受影响。

**7788 端口被占了？**
自动往后找空位（最多 20 个），实际地址印在启动日志里。

**数据准不准？**
和原始库逐条对得上。跑 `python3 test/verify-against-sources.py` 独立复算任意一天，和页面对账。

**能部署到服务器 / 局域网共享吗？**
它是单机工具：数据在各自主机的用户目录里，服务只监听 `127.0.0.1`。多机就每台跑一份；真要远程看，自己加反向代理和鉴权。

## ☁️ 部署到你的服务器（可选）

默认形态是**纯本地**服务（127.0.0.1，无需登录）。想让 `https://你的域名` 在外网访问：

1. 服务器 `git clone` 本仓库 + Node 22.13+，生成登录凭据（密码只以 scrypt 哈希落盘，不进 git）：
   ```bash
   node scripts/hash-password.js 你的用户名 --save   # 写服务器本地 config/auth.json
   ```
2. 本机（数据源侧）打包脱敏数据并定时同步：
   ```bash
   ./scripts/cloud-sync.sh user@server:/srv/ai-quota-config   # 归档 backup + 去密钥 plans，密钥零出境
   ```
3. 服务以只读模式跑 + 反代配 HTTPS 与 `proxy_set_header Host $host`：
   ```bash
   AI_QUOTA_HISTORY=readonly AQD_HOSTS=quota.example.com node server/index.js
   ```

完整清单（Caddy/nginx/systemd、安全核对表）见 **[docs/DEPLOY.md](docs/DEPLOY.md)**。云端拿不到任何 API Key——采集永远发生在你自己的电脑上，服务器只是「显示器」。

## 🗺️ Roadmap

- ✅ 历史数据持久化（v1.5 已交付）：每日聚合写入本地 SQLite，原始日志清理后历史不丢
- ✅ 额度预警全端可配置（v1.5 已交付，v1.7 增企业微信）：五通道推送与阈值进设置面板
- ✅ v1.6 已交付：Web UI 数据看板重设计 · 在线更新模型单价（价格源 JSON）· 工具卡片显隐 · `/Applications` 一键启动器
- ✅ v1.7 已交付：网络流量按网络聚合（目标进度条）· VPN 流量包额度与续订预警 · 登录鉴权 + 域名/云端零密钥部署 · 站内通知中心 · 缺失模型单价自动补充 · Codex 官方会话采集 · 套餐性价比对比
- **Web 端英文化**：界面 i18n（当前 README.en 读者点进来是中文 UI，欢迎 PR）
- **版本更新检查**：只读轮询 GitHub Releases 提示新版本（可关）
- macOS 二进制签名公证：让 Release 下载的 App 免除右键打开步骤（需要 Apple 开发者账号）

## 🪟 Windows 端说明

Windows 托盘 / 桌面卡片（`tray.ps1` / `widget.ps1`）为**社区验证阶段**：静态合规（PS 5.1 语法、UTF-8 BOM）已确认，但尚未经真机大规模回归，遇问题欢迎提 Issue。

## 🔒 隐私与安全

- 所有采集**只读**，绝不写任何工具的数据库
- API Key / OAuth Token 只存本机 `config/plans.json`（文件权限 600、原子写入），**任何接口都不会返回密钥明文**；登录凭据另存 `config/auth.json`（只有 scrypt 哈希，同样不进版本库）
- 默认只监听 `127.0.0.1`，外面访问不到；启用云端部署时凭据即门禁（scrypt + 会话 cookie + 限流），且部署包机械性剥除全部密钥（`scripts/deploy-pack.js`）
- 不上传、不同步、不打点——你的用量数据只属于你

## 📂 目录结构

```
server/index.js         HTTP 服务 + 60s 定时刷新
server/collectors/      用量 / 实时额度 / API 余额 / 网络流量 / VPN 流量包采集器
server/lib/             计价 / 聚合 / 配置 / auth（登录）+ history.js（归档）/ alerts.js（预警）/ report.js（周月报）
web/                    前端单页（零依赖）+ login.html（自包含登录页）
mcp/mcp.js              MCP Server（兼 CLI）
menubar/                macOS 菜单栏（Swift）+ Windows 托盘（PowerShell，可选）
desktop/                macOS 桌面组件（Swift）+ Windows 桌面卡片（PowerShell，可选）
start-all / stop-all    一键启动/停止（.sh = macOS/Linux，.cmd = Windows）
scripts/                辅助脚本（token 同步、演示数据、hash-password / deploy-pack / cloud-sync、Windows 启停）
config/plans.json       用户配置（自动生成，不进版本库）
test/                   单元测试 + 数据核验
docs/                   设计文档 + 截图 + 图文手册（USER_GUIDE.md）
```

## License

[MIT](LICENSE)
