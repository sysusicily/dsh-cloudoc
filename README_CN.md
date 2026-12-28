<div align="center">
  <img src="./icon.svg" alt="我的云文档 Logo" width="72" height="72" />
  <h1>我的云文档 (<code>dsh-cloudoc</code>)</h1>
  <p><strong>在 DeepSeek Harness 输入框打一个 <code>#</code>，直接浏览、搜索、引用并按需读取你的腾讯文档、WPS 金山文档与飞书文档 —— 全程免营业执照。</strong></p>

  <p>
    <a href="#-快速开始"><strong>快速开始</strong></a> ·
    <a href="./README.md">English</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/issues">反馈 Bug</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/discussions">社区讨论</a>
  </p>

  <p>
    <a href="https://github.com/sysusicily/dsh-cloudoc/stargazers"><img src="https://img.shields.io/github/stars/sysusicily/dsh-cloudoc?style=flat-square" alt="Stars" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-11654f?style=flat-square" alt="License: Apache-2.0" /></a>
    <a href="https://github.com/sysusicily/dsh-cloudoc/releases"><img src="https://img.shields.io/badge/version-0.1.0-0f8a6c?style=flat-square" alt="Version 0.1.0" /></a>
    <img src="https://img.shields.io/badge/DSH-%3E%3D0.2.2--rc.5-3b5bdb?style=flat-square" alt="DSH >= 0.2.2-rc.5" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20" />
  </p>
</div>

<div align="center">
  <img src="./assets/screenshots/zh/01-mention-picker.png" alt="我的云文档 — 输入框 # 唤起三栏云文档检索面板" width="100%" />
</div>

---

## ✨ 为什么选择 dsh-cloudoc？

每次让 AI 看云文档都要先导出 Markdown、再整篇粘贴进对话框，不仅浪费上下文 Token，原文档一改还得重来。**`dsh-cloudoc`** 彻底解决这个痛点：

- ⚡ **原生 `#` 唤起三栏面板**：在 DSH 输入框直接打 `#`（与内置 `@` 文件引用互不冲突），支持 300ms 防抖搜索、中文输入法 `isComposing` 护栏、目录面包屑钻取与元数据预览，选中即插入可点击打开原文的原生 `ReferenceChip`（单条最多 8 篇）。
- 🪪 **免营业执照接入三大平台**：个人直接连通 **腾讯文档**（官方远程 HTTP MCP）、**WPS 金山文档**（官方 `kdocs-cli` + 系统钥匙串）与 **飞书文档**（免费团队自建应用 + 官方 `lark-cli`），内置 **AI 一键引导配置**。
- 💰 **零 Token 浪费（按需读取正文）**：发送时 `agent/pre-step` 仅注入轻量引用元信息，Agent 真正需要内容时才调用 `read_cloudoc`（支持全量或 `offset`/`maxChars` 分段读取）。
- 🛡️ **本地直连 + 限流与额度保护**：无第三方中转，`0600` 权限本地存储 + `execFile(..., { shell: false })` 防注入；按目录懒加载缓存 + HTTP 429 指数退避 + `stale-while-error` 兜底横幅 + 飞书月度免费额度持久化统计。

```mermaid
flowchart LR
    C["DSH 输入框输入 #<br/>(与内置 @ 文件引用互不冲突)"] --> P["三栏「我的云文档」面板<br/>快捷视图 · 目录搜索 · 元数据预览"]
    P --> CH["原生 ReferenceChip<br/>点击打开原文 · 单条最多 8 篇"]
    CH --> H["agent/pre-step 钩子<br/>仅注入轻量引用元信息"]
    H --> T["read_cloudoc 按需读取<br/>默认全文，支持 offset / maxChars 分段"]
    T --> D1["腾讯文档 (官方 HTTP MCP)"]
    T --> D2["WPS 金山文档 (kdocs-cli)"]
    T --> D3["飞书文档 (团队应用 + lark-cli)"]
```

---

## 📸 界面预览

<div align="center">
  <img src="./assets/screenshots/zh/02-settings-page.png" alt="我的云文档 — 3/3 平台已连接管理页" width="100%" />
  <p><sub><strong>我的云文档管理页（3 / 3 平台已连接）</strong> —— 腾讯文档、WPS 金山文档与飞书文档均支持 AI 引导或手动配置，自带脱敏展示、一键试拉目录、版本更新检测与飞书免费月度额度统计</sub></p>
</div>

---

## 📊 方案对比

| 能力维度 | `dsh-cloudoc` | 手动导出 / 复制粘贴 | 企业级文档连接器 | 全量同步 RAG 方案 |
| :--- | :---: | :---: | :---: | :---: |
| **个人可用（免营业执照）** | ✅ 三大平台均支持 | ✅ | ❌ 常需企业管理员 | ⚠️ OAuth 配置复杂 |
| **原生 `#` 面板 + 可点击引用 Chip** | ✅ 三栏界面 + 键盘导航 | ❌ 切窗口找链接 | ❌ 只能贴链接或斜杠 | ❌ 盲召回无法精准指代 |
| **零 Token 浪费（按需读取）** | ✅ 先传轻量引用，按需读正文 | ❌ 整篇粘贴挤爆上下文 | ⚠️ 常整页塞入 Prompt | ⚠️ 切块破坏表格结构 |
| **内置 AI 一键引导配置** | ✅ Agent 装 CLI + 弹浏览器登录 | — | ❌ 翻几十页开放平台文档 | ❌ 需运维向量库与同步 |
| **纯本地直连（无第三方中转）** | ✅ 官方 MCP/CLI + 系统钥匙串 | ✅ | ❌ 第三方云中转 | ❌ 外部向量库 |
| **429 退避与免费额度保护** | ✅ 懒加载缓存 + 兜底横幅 | — | ⚠️ 基础 | ⚠️ 全量拉取极易触顶 |

---

## 🚀 快速开始

> **还没装 DeepSeek Harness？** 在 Node.js ≥ 20 下运行 `npx @deepseek-ai/dsh web` 即可免安装启动 Web 工作台。请务必通过 `dsh plugin add`（或 DSH 左侧栏 **插件 → 添加插件**）安装。

### 方式 1：GitHub 一行直装（推荐，仓库已含预构建 `lib/`）
```bash
# 1. 直接安装到 DeepSeek Harness（无需本机编译）
dsh plugin --profile web add github:sysusicily/dsh-cloudoc

# 2. 启动 DSH Web（桌面端请重启 App）
dsh web

# 3. 点左侧栏「我的云文档」→「AI 引导配置」，完成后在任意对话输入 # 即可引用云文档！
```

### 方式 2：DSH 图形界面零命令行安装
1. 在 DSH 左侧栏点击 **插件 → 添加插件**。
2. 粘贴 `https://github.com/sysusicily/dsh-cloudoc` 并点击 **安装**。
3. 打开左侧栏 **我的云文档**，按提示一键接入腾讯文档、WPS 或飞书文档。

### 方式 3：从源码本地安装
```bash
git clone https://github.com/sysusicily/dsh-cloudoc.git
cd dsh-cloudoc
pnpm install && pnpm build
dsh plugin --profile web add "$(pwd)"
```

---

## 🔗 三大云文档平台接入

打开左侧栏 **我的云文档** 可见 `X / 3` 接入进度，每个平台均可走 **AI 一键引导配置** 或手动完成：

| 平台 | 官方方案 | 免营业执照 | 接入方式 | 环境变量（可选） |
| :--- | :--- | :---: | :--- | :--- |
| **腾讯文档** | 官方远程 HTTP MCP（`https://docs.qq.com/openapi/mcp`） | ✅ | 打开 [官方 MCP 授权页](https://docs.qq.com/open/auth/mcp.html) 用个人 QQ/微信生成 Token，填入管理页保存（Header 用原始 Token，无需 `Bearer` 前缀） | `DSH_CLOUDOC_QQDOCS_TOKEN`、`TENCENT_DOCS_TOKEN` |
| **WPS 金山文档** | 官方 `kdocs-cli`（系统钥匙串 Keychain） | ✅ | 管理页一键安装 `kdocs-cli`，再点击「浏览器登录 WPS」完成授权 | —（自动复用系统钥匙串） |
| **飞书文档** | 免费团队自建应用 + 官方 `lark-cli`（`user_access_token`） | ✅ | 先切换到免费「企业/团队」身份（纯个人版会被策略拦截），在 [飞书开放平台](https://open.feishu.cn/app) 建自建应用，配回调 `http://localhost:3000/callback`，开通 `drive:drive:readonly`（可选 `wiki:wiki:readonly`、`search:docs:read`）并发布；管理页填 `App ID / Secret` 后点「浏览器登录飞书」 | `DSH_CLOUDOC_FEISHU_APP_ID`、`DSH_CLOUDOC_FEISHU_APP_SECRET` |

---

## 🔒 隐私安全与项目架构

- **零硬编码密钥**：凭据默认存在 `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json`（或 `<profileDir>/dsh-cloudoc/dsh-cloudoc.json`，权限 `0600`）；前端 RPC 与日志仅返回脱敏摘要；WPS 直接复用系统 Keychain。
- **防命令注入**：所有本地 CLI 均通过 `execFile(..., { shell: false })` 参数数组调用。
- **响应式与无障碍**：`< 680px` 自动折叠辅助栏，完整 ARIA 语义与键盘导航（`↑` `↓` `Enter` `←` `Esc`）。

<details>
<summary><strong>🏗️ 目录结构、本地开发、卸载与发布指南</strong></summary>

```text
dsh-cloudoc/
├── src/
│   ├── shared/protocol.ts             # 统一 CloudocNode / Citation / RPC / Settings 与脱敏工具
│   ├── host/                          # Cordis 入口、RPC、多平台路由、TTL 缓存、0600 配置、MCP 客户端、钩子、工具与 3 平台适配器
│   └── shell/                         # 原生 `#` 监听、三栏面板、AI 引导/手动配置页与双语文案
├── tests/                             # Vitest 单元测试与 happy-dom UI 测试
└── scripts/                           # build.mjs、dev-web.sh 与 publish-dsh-market.sh
```

```bash
# 本地开发与测试（Node >= 20, pnpm >= 10）
pnpm typecheck && pnpm test && pnpm build

# 一键编译 + 按需安装 + 拉起本地 DSH Web（先配好 .env 中的 DSH_REPO_DIR）
cp .env.example .env && pnpm run dev:web

# 卸载
dsh plugin --profile <profile> remove @sysusicily/dsh-cloudoc

# 发布到 dsh-market（需提前 gh auth login）
pnpm run publish:dsh-market:dry
pnpm run publish:dsh-market
```

</details>

---

## 🗺️ 路线图

- [x] 腾讯文档、WPS 金山文档与飞书文档个人免执照接入
- [x] 原生 `#` 三栏检索面板、键盘导航与可点击 `ReferenceChip`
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
  如果 <strong>dsh-cloudoc</strong> 帮你省下了来回导出文档的时间，欢迎点一颗 ⭐️ Star 支持一下！
</div>
