# dsh-cloudoc

**简体中文** | [English](./README.en.md)

> License: [Apache-2.0](./LICENSE) · Node.js `>= 20` · pnpm `>= 10` · `deepseek-harness >= 0.2.2-rc.5`

`dsh-cloudoc`（`@sysusicily/dsh-cloudoc`）是一个独立的 **deepseek-harness (`dsh`)** 插件。在对话输入框上方引用条输入 `#` 即可唤起三栏云文档面板（避免与 DSH 内置 `@` 文件/会话引用冲突），浏览或搜索个人 **腾讯文档**、**WPS 金山文档** 与 **飞书文档** 的目录与文件，将选中文档以轻量引用 Chip 挂载到当前会话，并由 Agent 通过 `read_cloudoc` 工具按需读取正文。

---

## 核心特性

- **全平台个人版免企业认证**：仅使用三大平台官方公开的个人 MCP / CLI 能力，无需企业营业执照。
- **三栏 `# 云文档` 唤起面板（不与 `@` 冲突）**：
  - **左栏快捷视图**：我的文档 / 最近访问 / 星标收藏 / 与我共享
  - **中栏浏览与搜索**：平台筛选 Tab、文件类型胶囊、目录面包屑钻取、关键词高亮、300ms 防抖与 `requestSeq` 竞态丢弃、中文输入法 `isComposing` 护栏
  - **右栏元数据预览**：类型、路径、更新时间、ID、`引用到当前对话` / `进入此文件夹` / `打开原云文档`
  - **响应式与无障碍**：`< 860px` 窄屏自动折叠辅助栏；完整 ARIA `combobox` / `listbox` / `aria-live` 语义与键盘导航（`↑`/`↓`/`Enter`/`←`/`Esc`/`Backspace`）
- **插件内置引导式配置页**：侧边栏打开「云文档」即可看到 `X / 3` 接入进度条与三平台分步交互向导，支持一键「浏览器登录 WPS / 飞书」、一键「测试试拉目录」和一键复制安装命令/回调 URL。
- **轻量引用 + 按需读取**：选中文档仅注入轻量引用 Chip（自动按 `provider:id` 去重、单条最多 8 篇），通过 `agent/pre-step` 钩子自动告知 Agent 按需调用 `read_cloudoc` 并按字符上限截断，不撑爆上下文。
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

安装完成后重启 `dsh`，在左侧边栏点击「云文档」图标即可进入内置引导式配置页。

---

## 三平台个人版免企业配置

所有配置步骤均已内置在插件「云文档」管理页中，也支持环境变量覆盖：

| 平台 | 官方个人方案 | 免企业 | 接入方式 | 环境变量（可选） |
| :--- | :--- | :---: | :--- | :--- |
| **腾讯文档** | 官方远程 HTTP MCP（`https://docs.qq.com/openapi/mcp`） | ✅ | 打开 [官方 MCP 授权页](https://docs.qq.com/open/auth/mcp.html) 用个人 QQ/微信生成 Token，直接填入插件管理页保存（Header 严格使用 `Authorization`，无需加 `Bearer`） | `DSH_CLOUDOC_QQDOCS_TOKEN` 或 `TENCENT_DOCS_TOKEN` |
| **WPS 金山文档** | 官方 `kdocs-cli`（系统钥匙串 Keychain） | ✅ | 安装 `kdocs-cli` 后在插件管理页点击「浏览器登录 WPS」完成授权 | —（自动复用系统钥匙串） |
| **飞书文档** | 个人免费自建应用 + 官方 `lark-cli`（`user_access_token`） | ✅ | 在 [飞书开放平台](https://open.feishu.cn/app) 建个人自建应用，配回调 `http://localhost:3000/callback`、开 `drive:drive.readonly` 并发布，管理页填 `App ID / Secret` 并点「浏览器登录飞书」 | `DSH_CLOUDOC_FEISHU_APP_ID`、`DSH_CLOUDOC_FEISHU_APP_SECRET` |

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
│   │   ├── tool.ts                    # read_cloudoc Agent Tool
│   │   └── adapters/
│   │       ├── qqdocs-mcp.ts          # 腾讯文档远程 MCP 适配器
│   │       ├── wps-kdocs.ts           # WPS kdocs-cli / Skill Hub MCP 适配器
│   │       └── feishu-personal.ts     # 飞书个人 BYO lark-cli 适配器
│   └── shell/
│       ├── index.ts                   # DSH Shell 入口（挂载 sidebar / main / conversation.input.dock）
│       ├── CloudocComposerBar.tsx     # 伴随引用条、# 触发、IME 护栏与 Chip 管理
│       ├── CloudocMentionPopover.tsx  # 三栏 # 云文档浮层与全状态 UI
│       ├── CloudocSettingsPage.tsx    # 内置分步引导配置页与一键登录/试拉目录
│       ├── remote.ts                  # Typert 客户端 RPC 描述符
│       ├── slots.ts                   # DSH UI 插槽类型声明
│       └── locales.ts / i18n.ts       # 中英双语文案
├── scripts/
│   ├── build.mjs                      # 并行执行 tsc (Host) 与 tsdown (Browser Client)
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
- 本地凭据文件默认保存在 `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json`（权限 `0600`），所有前端状态接口与日志均只返回脱敏摘要；WPS CLI 模式直接复用操作系统钥匙串（Keychain）。
- 所有外部 CLI 子进程调用均使用 `execFile(..., { shell: false })` 参数数组，杜绝 shell 命令注入。

---

## 许可证

本项目基于 [Apache License 2.0](./LICENSE) 开源。
