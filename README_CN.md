<div align="center">
  <img src="./icon.svg" alt="我的云文档 Logo" width="72" height="72" />
  <h1>我的云文档 (<code>dsh-cloudoc</code>)</h1>
  <p><strong>在 DeepSeek Harness 输入框打一个 <code>#</code>，直接浏览、搜索、引用并按需读取你的腾讯文档、WPS 金山文档、飞书文档与钉钉文档（企业身份）。</strong></p>

  <p>
    <a href="#-快速开始"><strong>快速开始</strong></a> ·
    <a href="./README.md">English</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/releases/latest">最新版本</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/issues">反馈 Bug</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/discussions">社区讨论</a>
  </p>

  <p>
    <a href="https://github.com/sysusicily/dsh-cloudoc/stargazers"><img src="https://img.shields.io/github/stars/sysusicily/dsh-cloudoc?style=flat-square" alt="Stars" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-11654f?style=flat-square" alt="License: Apache-2.0" /></a>
    <a href="https://www.npmjs.com/package/@sysusicily/dsh-cloudoc"><img src="https://img.shields.io/npm/v/@sysusicily/dsh-cloudoc?style=flat-square&color=0f8a6c" alt="npm version" /></a>
    <img src="https://img.shields.io/badge/DSH-%3E%3D0.2.2--rc.5-3b5bdb?style=flat-square" alt="DSH >= 0.2.2-rc.5" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20" />
  </p>
</div>

<div align="center">
  <img src="./assets/screenshots/zh/01-mention-picker.png" alt="我的云文档 — 输入框打 # 浏览腾讯文档、WPS、飞书与钉钉" width="100%" />
</div>

---

## ✨ 为什么选择 dsh-cloudoc？

想让 AI 处理云文档时，通常要先把文件下载下来，再上传给 Agent。步骤多，用起来不方便；文档改过之后，还得重新下载、重新上传。用 **`dsh-cloudoc`**，在对话里直接选中云文档就能交给 AI：

- ⚡ **输入 `#` 就能选文档**：在输入框打 `#`，弹出文档列表。可以搜索、按文件夹浏览，选中后会出现可点击的引用，点一下就能打开原文。一条消息最多引用 8 篇。
- 🪪 **接入常用云文档**：支持腾讯文档、WPS 金山文档、飞书文档，以及已有企业身份的钉钉文档。管理页里有 AI 引导配置，按提示登录即可。
- 📄 **需要时再读正文**：发送时只带上文档引用，AI 真正要看内容时再去读取，也可以按段落分段读取。文档改过之后，下次读取就是最新内容。
- 🛡️ **走官方接口，数据留在本机**：不经过第三方中转。登录信息保存在本地；访问过快时会自动放慢，并提示飞书免费额度用量。

```mermaid
flowchart LR
    C["输入框打 #"] --> P["搜索或浏览云文档"]
    P --> CH["插入可点击的文档引用"]
    CH --> T["AI 需要时再读取正文"]
    T --> D1["腾讯文档"]
    T --> D2["WPS 金山文档"]
    T --> D3["飞书文档"]
    T --> D4["钉钉文档"]
```

---

## 📸 界面预览

<div align="center">
  <img src="./assets/screenshots/zh/02-settings-page.png" alt="我的云文档 — 腾讯文档、WPS 金山文档、飞书文档与钉钉文档管理页" width="100%" />
  <p><sub><strong>我的云文档管理页</strong> —— 腾讯文档、WPS 金山文档、飞书文档与钉钉文档均支持 AI 引导或手动配置，自带脱敏展示、一键试拉目录、版本更新检测与飞书免费月度额度统计</sub></p>
</div>

---

## 📊 方案对比

| 能力维度 | `dsh-cloudoc` | 下载再上传 | 企业级文档连接器 | 全量同步 RAG 方案 |
| :--- | :---: | :---: | :---: | :---: |
| **账号要求** | ✅ 腾讯 / WPS 个人账号；飞书免费团队；钉钉需已有企业身份 | ✅ | ❌ 常需企业管理员 | ⚠️ OAuth 配置复杂 |
| **输入 `#` 选文档 + 可点击引用** | ✅ 搜索、按文件夹浏览、键盘操作 | ❌ 切窗口找链接 | ❌ 只能贴链接或斜杠 | ❌ 盲召回无法精准指代 |
| **需要时再读正文** | ✅ 先带上引用，需要时再读 | ❌ 整文件上传 | ⚠️ 常整页塞入对话 | ⚠️ 切块破坏表格结构 |
| **内置 AI 引导配置** | ✅ Agent 协助安装并打开登录 | — | ❌ 翻几十页开放平台文档 | ❌ 需运维向量库与同步 |
| **官方接口，数据留在本机** | ✅ 官方 MCP/CLI，登录信息留在本机 | ✅ | ❌ 第三方云中转 | ❌ 外部向量库 |
| **访问过快与额度提示** | ✅ 自动放慢，并提示飞书免费额度 | — | ⚠️ 基础 | ⚠️ 全量拉取极易触顶 |

---

## 🚀 快速开始

> **还没装 DeepSeek Harness？** 在 Node.js ≥ 20 下运行 `npx @deepseek-ai/dsh web` 即可免安装启动 Web 工作台。请务必通过 `dsh plugin add`（或 DSH 左侧栏 **插件 → 添加插件**）安装。

### 方式 1：从 npm 安装（推荐，DSH 插件页支持查看版本与一键更新）
1. 在 DSH 左侧栏点击 **插件 → 添加插件**。
2. 搜索或输入 `@sysusicily/dsh-cloudoc`（推荐；不带 scope 的 `dsh-cloudoc` 同样可用）并点击 **安装**。
   或通过命令行安装：
   ```bash
   # 1. 按 npm 包名安装到 DeepSeek Harness（不带 scope 的 `dsh-cloudoc` 同样可用）
   dsh plugin --profile web add @sysusicily/dsh-cloudoc

   # 2. 启动 DSH Web（桌面端请重启 App）
   dsh web
   ```
3. 点左侧栏「我的云文档」→「AI 引导配置」，完成后在任意对话输入 `#` 即可引用云文档！

### 方式 2：Release 安装包直装（无需本机安装 Git）
1. 在 DSH 左侧栏点击 **插件 → 添加插件**。
2. 粘贴以下最新 Release `.tgz` 直链（未装 Git 的 Windows / macOS 均可直接安装）并点击 **安装**：
   ```text
   https://github.com/sysusicily/dsh-cloudoc/releases/latest/download/dsh-cloudoc.tgz
   ```
   或通过命令行安装：
   ```bash
   dsh plugin --profile web add https://github.com/sysusicily/dsh-cloudoc/releases/latest/download/dsh-cloudoc.tgz
   ```

> 也可前往 [Releases](https://github.com/sysusicily/dsh-cloudoc/releases) 页面手动下载 `dsh-cloudoc-0.1.0.tgz`，在添加插件时填入本地文件路径安装。

### 方式 3：GitHub 仓库直装（需本机安装 Git，仓库已含预构建 `lib/`）
```bash
dsh plugin --profile web add github:sysusicily/dsh-cloudoc
```
或在 DSH 左侧栏 **插件 → 添加插件** 中粘贴 `https://github.com/sysusicily/dsh-cloudoc`。

### 方式 4：从源码本地安装
```bash
git clone https://github.com/sysusicily/dsh-cloudoc.git
cd dsh-cloudoc
pnpm install && pnpm build
dsh plugin --profile web add "$(pwd)"
```

---

## 🔗 四大云文档平台接入

打开左侧栏 **我的云文档** 可见 `X / 4` 接入进度，每个平台均可走 **AI 一键引导配置** 或手动完成：

| 平台 | 官方方案 | 账号前置条件 | 接入方式 | 环境变量（可选） |
| :--- | :--- | :---: | :--- | :--- |
| **腾讯文档** | 官方远程 HTTP MCP（`https://docs.qq.com/openapi/mcp`） | 个人账号（免执照） | 打开 [官方 MCP 授权页](https://docs.qq.com/open/auth/mcp.html) 用个人 QQ/微信生成 Token，填入管理页保存（Header 用原始 Token，无需 `Bearer` 前缀） | `DSH_CLOUDOC_QQDOCS_TOKEN`、`TENCENT_DOCS_TOKEN` |
| **WPS 金山文档** | 官方 `kdocs-cli`（系统钥匙串 Keychain） | 个人账号（免执照） | 管理页一键安装 `kdocs-cli`，再点击「浏览器登录 WPS」完成授权 | —（自动复用系统钥匙串） |
| **飞书文档** | 免费团队自建应用 + 官方 `lark-cli`（`user_access_token`） | 免费 1 人团队 | 先切换到免费「企业/团队」身份（纯个人版会被策略拦截），在 [飞书开放平台](https://open.feishu.cn/app) 建自建应用，配回调 `http://localhost:3000/callback`，开通 `drive:drive:readonly`（可选 `wiki:wiki:readonly`、`search:docs:read`）并发布；管理页填 `App ID / Secret` 后点「浏览器登录飞书」 | `DSH_CLOUDOC_FEISHU_APP_ID`、`DSH_CLOUDOC_FEISHU_APP_SECRET` |
| **钉钉文档** | 官方 `dws` CLI（`dingtalk-workspace-cli`，用户态 OAuth） | 已有钉钉企业身份 | 仅支持已加入钉钉企业的用户（不引导新建企业），需企业管理员在 [钉钉开发者后台](https://open-dev.dingtalk.com/) 开启「CLI 访问管理」。管理页一键安装 `dws` → 浏览器登录选择已有企业 → 支持下拉切换目标企业 `--profile <corpId:userId>`（不影响终端默认 Profile），支持在线文档 `.adoc`、在线表格 `.axls`、AI 表格 `.able`、脑图 `.amind`、白板 `.adraw` 及钉盘文本/OOXML 文件全类型读取。 | `DSH_CLOUDOC_DINGTALK_PROFILE`、`DSH_CLOUDOC_DINGTALK_CLI_PATH` |

---

## 🔒 隐私安全与项目架构

- **登录信息留在本机**：Token 和 App Secret 默认存在 `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json`（或 `<profileDir>/dsh-cloudoc/dsh-cloudoc.json`，权限 `0600`）。页面和日志只显示脱敏摘要。WPS 与钉钉复用本机官方 CLI 的登录状态。
- **本地命令更安全**：本地 CLI 通过 `execFile(..., { shell: false })` 按参数列表调用。
- **键盘和小屏幕**：文档列表支持 `↑` `↓` `Enter` `←` `Esc`，窗口窄于 `680px` 时会收起辅助区域。

<details>
<summary><strong>🏗️ 目录结构、本地开发、卸载与发布指南</strong></summary>

```text
dsh-cloudoc/
├── src/
│   ├── shared/protocol.ts             # 统一 CloudocNode / Citation / RPC / Settings 与脱敏工具
│   ├── host/                          # Cordis 入口、RPC、多平台路由、TTL 缓存、0600 配置、MCP 客户端、钩子、工具与 4 平台适配器
│   └── shell/                         # 原生 `#` 监听、文档选择面板、AI 引导/手动配置页与双语文案
├── tests/                             # Vitest 单元测试与 happy-dom UI 测试
└── scripts/                           # build.mjs、dev-web.sh、publish-npm.sh 与 publish-dsh-market.sh
```

```bash
# 本地开发与测试（Node >= 20, pnpm >= 10）
pnpm typecheck && pnpm test && pnpm build

# 一键编译 + 按需安装 + 拉起本地 DSH Web（先配好 .env 中的 DSH_REPO_DIR）
cp .env.example .env && pnpm run dev:web

# 卸载
dsh plugin --profile <profile> remove @sysusicily/dsh-cloudoc

# 一键发布到 npm（自动递增 patch 版本、类型检查、测试、构建并同步推送带/不带 scope 双包）
./scripts/publish-npm.sh

# 发布到 dsh-market（需提前 gh auth login）
pnpm run publish:dsh-market:dry
pnpm run publish:dsh-market
```

</details>

---

## 🗺️ 路线图

- [x] 腾讯文档、WPS 金山文档、飞书文档与钉钉文档（已有企业用户 `dws` CLI）接入
- [x] 原生 `#` 文档选择面板、键盘导航与可点击引用
- [x] 内置 AI 引导配置（`configure_cloudoc`）与按需正文读取（`read_cloudoc`）
- [ ] 可选接入 Google Docs / Notion 个人连接器
- [ ] 电子表格按区域精准引用与预览

查看 [open issues](https://github.com/sysusicily/dsh-cloudoc/issues) 了解完整需求列表与讨论。

---

## 🤝 参与贡献

欢迎提交 Issue 和 Pull Request！

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feat/amazing-feature`)
3. 确保测试通过 (`pnpm typecheck && pnpm test && pnpm build`)
4. 提交改动 (`git commit -m 'feat: add amazing feature'`)
5. 推送分支 (`git push origin feat/amazing-feature`) 并提 PR

---

## 📄 开源协议

本项目基于 [Apache License 2.0](./LICENSE) 开源。

---

<div align="center">
  如果 <strong>dsh-cloudoc</strong> 帮你省下了下载再上传的时间，欢迎点一颗 ⭐️ Star 支持一下！
</div>
