<div align="center">
  <img src="./icon.svg" alt="dsh-cloudoc Logo" width="72" height="72" />
  <h1>My Cloud Docs (<code>dsh-cloudoc</code>)</h1>
  <p><strong>Type <code>#</code> in DeepSeek Harness to browse, cite, and read your personal Tencent Docs, WPS KDocs, and Feishu Docs on demand — with zero business license required.</strong></p>

  <p>
    <a href="#-quick-start"><strong>Quick Start</strong></a> ·
    <a href="./README_CN.md">简体中文</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/issues">Report Bug</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/discussions">Discussions</a>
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
  <img src="./assets/screenshots/en/01-mention-picker.png" alt="My Cloud Docs — Native # Picker in DSH Composer" width="100%" />
</div>

---

## ✨ Why dsh-cloudoc?

Exporting cloud documents to Markdown or pasting walls of text into chat wastes tokens and breaks every time the doc updates. **`dsh-cloudoc`** solves this by:

- ⚡ **Native `#` Three-Column Picker**: Type `#` right inside the DeepSeek Harness composer (alongside built-in `@` mentions) to filter, search with 300ms debounce + CJK IME guard, preview metadata, and insert clickable native `ReferenceChip` tags (up to 8 per message).
- 🪪 **No Business License Needed**: Connects personal **Tencent Docs** (official HTTP MCP), **WPS KDocs** (official `kdocs-cli` + OS Keychain), and **Feishu Docs** (free personal-team self-built app + official `lark-cli`), with built-in **AI Guided Setup**.
- 💰 **Zero Token Waste (On-Demand Reading)**: `agent/pre-step` injects lightweight citation metadata only; the Agent calls `read_cloudoc` (full or `offset`/`maxChars` segmented reads) only when it needs the body.
- 🛡️ **Local-First & Quota Resilient**: Direct official bridges with `0600` credential storage, `execFile(..., { shell: false })`, lazy folder caching, HTTP 429 exponential backoff, `stale-while-error` recovery, and persistent monthly Feishu quota tracking.

```mermaid
flowchart LR
    C["Type # in DSH Composer<br/>(Independent of built-in @ mentions)"] --> P["3-Column Cloud Picker<br/>Quick Views · Search & Breadcrumbs · Preview"]
    P --> CH["Native ReferenceChip<br/>Click to open original · Up to 8/msg"]
    CH --> H["agent/pre-step Hook<br/>Lightweight citation metadata only"]
    H --> T["read_cloudoc (On-Demand)<br/>Full or segmented (offset / maxChars)"]
    T --> D1["Tencent Docs (HTTP MCP)"]
    T --> D2["WPS KDocs (kdocs-cli)"]
    T --> D3["Feishu Docs (Team App + lark-cli)"]
```

---

## 📸 Screenshots

<div align="center">
  <img src="./assets/screenshots/en/02-settings-page.png" alt="My Cloud Docs — 3/3 Platforms Connected Settings Page" width="100%" />
  <p><sub><strong>My Cloud Docs Settings (3 / 3 Connected)</strong> — AI Guided or manual setup for Tencent Docs, WPS KDocs &amp; Feishu Docs, with masked tokens, live directory test, CLI/MCP version checks &amp; monthly quota tracking</sub></p>
</div>

---

## 📊 Comparison

| Capability | `dsh-cloudoc` | Manual Export / Copy-Paste | Enterprise Connectors | Full-Sync RAG Pipelines |
| :--- | :---: | :---: | :---: | :---: |
| **Works Without a Business License** | ✅ All 3 platforms | ✅ | ❌ Often needs org admin | ⚠️ Complex OAuth |
| **Native `#` Picker + Clickable Chip** | ✅ 3-column UI + keyboard nav | ❌ Window switching | ❌ URL-only commands | ❌ Blind top-k retrieval |
| **Zero Token Waste (On-Demand Read)** | ✅ Metadata first, body on demand | ❌ Pastes entire doc | ⚠️ Often dumps full page | ⚠️ Chunking breaks tables |
| **Built-In AI Guided Setup** | ✅ Agent installs CLI & opens login | — | ❌ Long admin docs | ❌ Vector DB + cron sync |
| **100% Local Direct Bridges** | ✅ Official MCP/CLI + OS Keychain | ✅ | ❌ Cloud relay server | ❌ External vector DB |
| **429 Backoff & Free-Tier Quota Guard** | ✅ Lazy cache + stale fallback | — | ⚠️ Basic | ⚠️ Heavy crawl usage |

---

## 🚀 Quick Start

> **New to DeepSeek Harness?** Launch a zero-install Web workbench first with `npx @deepseek-ai/dsh web` (Node.js ≥ 20). Always install via `dsh plugin add` (or DSH UI **Plugins → Add Plugin**).

### Option 1: Direct GitHub Install (Recommended — prebuilt `lib/` included)
```bash
# 1. Install into DeepSeek Harness (no local compile needed)
dsh plugin --profile web add github:sysusicily/dsh-cloudoc

# 2. Launch DSH Web (or restart DSH Desktop)
dsh web

# 3. Open "My Cloud Docs" in the left sidebar → run "AI Guided Setup", then type # in any chat!
```

### Option 2: Zero-CLI Install via DSH UI
1. Open **Plugins → Add Plugin** in the DSH left sidebar.
2. Paste `https://github.com/sysusicily/dsh-cloudoc` and click **Install**.
3. Open **My Cloud Docs** in the sidebar to connect Tencent Docs, WPS KDocs, or Feishu Docs in 1 click.

### Option 3: From Source (Local Development)
```bash
git clone https://github.com/sysusicily/dsh-cloudoc.git
cd dsh-cloudoc
pnpm install && pnpm build
dsh plugin --profile web add "$(pwd)"
```

---

## 🔗 3-Platform Setup

Every platform supports **AI Guided Setup** (the Agent invokes `configure_cloudoc` and opens your browser) or manual setup in the **My Cloud Docs** sidebar page:

| Platform | Official Bridge | No Business License | Setup Overview | Optional Env Overrides |
| :--- | :--- | :---: | :--- | :--- |
| **Tencent Docs (腾讯文档)** | Remote Streamable HTTP MCP (`https://docs.qq.com/openapi/mcp`) | ✅ | Generate a personal token at [docs.qq.com/open/auth/mcp.html](https://docs.qq.com/open/auth/mcp.html) with QQ/WeChat and paste it in Settings (raw token in `Authorization`, no `Bearer` prefix) | `DSH_CLOUDOC_QQDOCS_TOKEN`, `TENCENT_DOCS_TOKEN` |
| **WPS KDocs (金山文档)** | Official `kdocs-cli` (OS Keychain) | ✅ | One-click install `kdocs-cli` in Settings → click **Browser Login WPS** | — (reuses OS Keychain) |
| **Feishu Docs (飞书文档)** | Free Team Self-Built App + Official `lark-cli` (`user_access_token`) | ✅ | Switch to a free **team** identity (pure personal accounts are blocked by policy), create a self-built app at [open.feishu.cn/app](https://open.feishu.cn/app) with redirect `http://localhost:3000/callback`, grant `drive:drive:readonly` (optional `wiki:wiki:readonly`, `search:docs:read`), publish, save `App ID / Secret`, and click **Browser Login Feishu** | `DSH_CLOUDOC_FEISHU_APP_ID`, `DSH_CLOUDOC_FEISHU_APP_SECRET` |

---

## 🔒 Privacy, Security & Architecture

- **Zero Hardcoded Secrets**: Credentials live locally at `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json` (or `<profileDir>/dsh-cloudoc/dsh-cloudoc.json`) with `0600` permissions; UI RPCs and logs expose masked summaries only; WPS uses OS Keychain directly.
- **No Shell Injection**: All CLI invocations execute via `execFile(..., { shell: false })` with argument arrays.
- **Accessible & Responsive UI**: Collapses auxiliary panes below `680px`, with full ARIA `combobox` / `listbox` / `aria-live` semantics and keyboard navigation (`↑` `↓` `Enter` `←` `Esc`).

<details>
<summary><strong>🏗️ Project Structure, Development, Uninstall & Publishing</strong></summary>

```text
dsh-cloudoc/
├── src/
│   ├── shared/protocol.ts             # Unified CloudocNode / Citation / RPC / Settings & redaction
│   ├── host/                          # Cordis entry, RPC, multi-provider service, TTL cache, 0600 config, HTTP MCP client, pre-step hook, tools & 3 adapters
│   └── shell/                         # Native `#` overlay, 3-column popover, AI guided/manual settings page & zh/en locales
├── tests/                             # Vitest unit & happy-dom UI interaction tests
└── scripts/                           # build.mjs, dev-web.sh & publish-dsh-market.sh
```

```bash
# Development & tests (Node >= 20, pnpm >= 10)
pnpm typecheck && pnpm test && pnpm build

# One-command dev loop (copy .env.example to .env and set DSH_REPO_DIR first)
cp .env.example .env && pnpm run dev:web

# Uninstall
dsh plugin --profile <profile> remove @sysusicily/dsh-cloudoc

# Publish to dsh-market (requires gh auth login)
pnpm run publish:dsh-market:dry
pnpm run publish:dsh-market
```

</details>

---

## 🗺️ Roadmap

- [x] Personal-account adapters for Tencent Docs, WPS KDocs & Feishu Docs
- [x] Native `#` three-column picker with keyboard nav & clickable `ReferenceChip`
- [x] Built-in AI Guided Setup (`configure_cloudoc`) & on-demand `read_cloudoc`
- [ ] Google Docs / Notion optional personal bridges
- [ ] Spreadsheet range-level citations & table preview

See the [open issues](https://github.com/sysusicily/dsh-cloudoc/issues) for a full list of proposed features and known issues.

---

## 🤝 Contributing

Contributions are welcome and greatly appreciated!

1. Fork the repository
2. Create your feature branch (`git checkout -b feat/amazing-feature`)
3. Run `pnpm typecheck && pnpm test && pnpm build`
4. Commit your changes (`git commit -m 'feat: add amazing feature'`)
5. Push to the branch (`git push origin feat/amazing-feature`) and open a Pull Request

---

## 📄 License

Distributed under the [Apache License 2.0](./LICENSE).

---

<div align="center">
  If <strong>dsh-cloudoc</strong> saves you time, please consider giving it a ⭐️ on GitHub!
</div>
