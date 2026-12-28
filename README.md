# dsh-cloudoc

**简体中文** | [English](./README.en.md)

> License: [Apache-2.0](./LICENSE) · Node.js `>= 20` · pnpm `>= 10` · `deepseek-harness >= 0.2.2-rc.5`

`dsh-cloudoc`（`@sysusicily/dsh-cloudoc`）是一个独立的 **deepseek-harness (`dsh`)** 插件。在 DSH 原生对话输入框中输入 `#` 即可唤起三栏「我的云文档」面板，浏览或搜索 **腾讯文档**、**WPS 金山文档** 与 **飞书文档** 的目录与文件。选中后会插入与 `@file` 相同的原生引用 Chip，点击可打开原文；Agent 再通过 `read_cloudoc` 按需读取正文。`#` 触发与 DSH 内置 `@` 文件/会话引用分开工作。

---

## 核心特性

- **免营业执照接入三大平台**：腾讯文档、WPS 使用官方个人 MCP / CLI；飞书使用免费「企业/团队」身份下的自建应用 + 官方 `lark-cli`。
- **原生输入框 `#` 唤起三栏面板**：
  - **左栏快捷视图**：我的文档 / 最近访问 / 星标收藏 / 与我共享
  - **中栏浏览与搜索**：平台筛选 Tab、文件类型胶囊、目录面包屑钻取、关键词高亮、300ms 防抖与 `requestSeq` 竞态丢弃、中文输入法 `isComposing` 护栏
  - **右栏元数据预览**：类型、路径、更新时间、ID、`引用到当前对话` / `进入此文件夹` / `打开原云文档`
  - **响应式与无障碍**：`< 680px` 窄屏自动折叠辅助栏；完整 ARIA `combobox` / `listbox` / `aria-live` 语义与键盘导航（`↑`/`↓`/`Enter`/`←`/`Esc`）
- **原生引用 Chip**：选中文档会替换 `#关键词`，插入 DSH 原生 `ReferenceChip`（与 `+` / `@file` 同类），按 `provider:id` 去重，单条最多 8 篇；点击 Chip 打开原云文档。
- **插件内置「我的云文档」配置页**：侧边栏打开后可见 `X / 3` 接入进度，每个平台均可选「AI 引导」或「手动配置」。支持一键安装 CLI、弹出系统浏览器登录、试拉目录、升级 CLI / 刷新 MCP，以及 24 小时静默版本检测。
- **轻量引用 + 按需读取**：发送时通过 `agent/pre-step` 注入轻量引用块；Agent 仅在需要正文时调用 `read_cloudoc`。默认返回完整内容，也可传入 `offset` / `maxChars` 分段读取。
- **限流退避与本地缓存**：按目录懒加载 + 可配 TTL 缓存 + HTTP 429 指数退避 + `stale-while-error` 兜底横幅与重试。

---

## 快速安装

### 从 GitHub 直装到 `deepseek-harness`

```bash
dsh plugin --profile web add https://github.com/sysusicily/dsh-cloudoc
```

### 从本地源码目录安装（本地开发）

```bash
pnpm install && pnpm build
dsh plugin --profile web add /path/to/dsh-cloudoc
```

安装完成后重启 `dsh`，在左侧边栏点击「我的云文档」即可进入配置页。

---

## 三平台接入

所有配置步骤均已内置在插件「我的云文档」管理页中，也支持环境变量覆盖。每个平台都可走「AI 一键引导配置」（Agent 调用 `configure_cloudoc` 并弹出系统浏览器），或按下面步骤手动完成。

| 平台 | 官方方案 | 免营业执照 | 接入方式 | 环境变量（可选） |
| :--- | :--- | :---: | :--- | :--- |
| **腾讯文档** | 官方远程 HTTP MCP（`https://docs.qq.com/openapi/mcp`） | ✅ | 打开 [官方 MCP 授权页](https://docs.qq.com/open/auth/mcp.html) 用个人 QQ/微信生成 Token，填入管理页保存（Header 使用原始 Token，无需加 `Bearer`） | `DSH_CLOUDOC_QQDOCS_TOKEN` 或 `TENCENT_DOCS_TOKEN` |
| **WPS 金山文档** | 官方 `kdocs-cli`（系统钥匙串 Keychain） | ✅ | 安装 `kdocs-cli` 后在管理页点击「浏览器登录 WPS」完成授权 | —（自动复用系统钥匙串） |
| **飞书文档** | 免费团队自建应用 + 官方 `lark-cli`（`user_access_token`） | ✅ | 先切换到免费「企业/团队」身份（纯个人版会被策略拦截），在 [飞书开放平台](https://open.feishu.cn/app) 建自建应用，配回调 `http://localhost:3000/callback`，开通 `drive:drive:readonly`（可选 `wiki:wiki:readonly`、`search:docs:read`）并发布；管理页填 `App ID / Secret` 后点「浏览器登录飞书」，仅申请最小只读权限 | `DSH_CLOUDOC_FEISHU_APP_ID`、`DSH_CLOUDOC_FEISHU_APP_SECRET` |

---

## 项目架构

```text
dsh-cloudoc/
├── src/
│   ├── shared/
│   │   └── protocol.ts                # 统一 CloudocNode / Citation / RPC / Settings 类型与脱敏工具
│   ├── host/
│   │   ├── index.ts                   # Cordis Host 插件入口
│   │   ├── remote.ts                  # Typert Remote RPC 服务 (remote.cloudoc)
│   │   ├── service.ts                 # 聚合路由、多平台故障隔离、429 退避、setup action
│   │   ├── cache.ts                   # TTL + stale-while-error 目录/搜索缓存
│   │   ├── config.ts                  # 0600 本地配置存储、环境变量覆盖与飞书月度额度持久化
│   │   ├── mcp-client.ts              # 通用 Streamable HTTP MCP 客户端（JSON + SSE）
│   │   ├── context.ts                 # agent/pre-step 会话引用上下文注入钩子
│   │   ├── updates.ts                 # CLI / MCP 版本与能力变更检测
│   │   ├── tool.ts                    # read_cloudoc / configure_cloudoc Agent Tools
│   │   └── adapters/
│   │       ├── qqdocs-mcp.ts          # 腾讯文档远程 MCP 适配器
│   │       ├── wps-kdocs.ts           # WPS kdocs-cli / Skill Hub MCP 适配器
│   │       └── feishu-personal.ts     # 飞书团队自建应用 + lark-cli 适配器
│   └── shell/
│       ├── index.ts                   # DSH Shell 入口（sidebar.panellist / main / conversation.input.overlay）
│       ├── CloudocNativeOverlay.tsx   # 监听原生输入框 `#`，插入 ReferenceChip
│       ├── CloudocMentionPopover.tsx  # 三栏「我的云文档」浮层与全状态 UI
│       ├── CloudocSettingsPage.tsx    # AI 引导 / 手动配置页与一键登录、试拉目录、升级
│       ├── setup-prompts.ts           # AI 引导配置提示词
│       ├── remote.ts                  # Typert 客户端 RPC 描述符
│       ├── slots.ts                   # DSH UI 插槽类型声明
│       └── locales.ts / i18n.ts       # 中英双语文案
├── locale/                            # 插件元数据中英文字典
├── scripts/
│   ├── build.mjs                      # 并行执行 tsc (Host) 与 tsdown (Browser Client)
│   ├── dev-web.sh                     # 编译、按需安装到 DSH web profile 并拉起本地 Web
│   └── publish-dsh-market.sh          # 构建、推送 lib/、加 dsh-plugin 标签并提 awesome-dsh-plugin PR
├── tests/                             # Vitest 单元测试与 happy-dom UI 交互测试
├── cordis.patch.yml                   # DSH 插件声明补丁
└── package.json
```

---

## 开发命令

环境要求：Node.js `>= 20`、pnpm `>= 10`。

```bash
# 安装依赖
pnpm install

# TypeScript 类型检查（无产物输出）
pnpm typecheck

# 运行全量单元测试与 UI 交互测试
pnpm test

# 监听模式运行测试
pnpm test:watch

# 构建 Host (lib/host) 与 Web Client Bundle (lib/client/index.js)
pnpm build

# 一键编译本插件 + 按需安装到 DSH web profile（已是最新则跳过）+ 拉起本地 deepseek-harness Web
# 需先复制 .env.example 为 .env 并填写 DSH_REPO_DIR
cp .env.example .env
pnpm run dev:web

# 清理构建产物与增量缓存
pnpm clean
```

---

## 发布到 dsh-market

`dsh-market` 索引来自 [`awesome-dsh-plugin/awesome-dsh-plugin`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 的目录条目，并要求 GitHub 仓库满足以下条件：

1. 仓库为 **Public**，默认分支为 `main`，且仓库创建时间满 **1 天**。
2. 仓库已提交源码变更并推送至 `origin/main`（发布脚本仅负责构建并提交 `lib/`）。
3. 本机已登录 GitHub CLI（`gh auth login`）。

### 预演发布（不提交、不推送、不发 PR）

```bash
pnpm run publish:dsh-market:dry
# 或
bash scripts/publish-dsh-market.sh --dry-run
```

### 正式发布到 dsh-market

```bash
pnpm run publish:dsh-market
# 或
bash scripts/publish-dsh-market.sh
```

脚本会自动完成：
1. 校验 `package.json`（`dsh.bundle.patch`）、`cordis.patch.yml`、Git 分支状态与仓库可见性；
2. 运行 `pnpm typecheck`、`pnpm test` 与 `pnpm build` 生成 `lib/host/index.js` 和 `lib/client/index.js`；
3. 自动提交更新后的 `lib/` 并推送至 `origin/main`；
4. 为仓库添加 GitHub Topic `dsh-plugin`；
5. Fork `awesome-dsh-plugin/awesome-dsh-plugin`，写入 `data/plugins/sysusicily__dsh-cloudoc.yml` 并自动创建收录 PR（PR 合并后通常 1 天内会被 `dsh-market` 索引上线）。

---

## 隐私与安全

- 仓库源码与构建产物中**零硬编码密钥**。
- 本地凭据文件默认保存在 `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json`（权限 `0600`）；若 DSH 提供 profile 目录，则写入对应 profile 下的 `dsh-cloudoc/dsh-cloudoc.json`。所有前端状态接口与日志均只返回脱敏摘要；WPS CLI 模式直接复用操作系统钥匙串（Keychain）。
- 所有外部 CLI 子进程调用均使用 `execFile(..., { shell: false })` 参数数组，杜绝 shell 命令注入。

---

## 许可证

本项目基于 [Apache License 2.0](./LICENSE) 开源。
