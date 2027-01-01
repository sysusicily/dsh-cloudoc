<div align="center">
  <img src="./icon.svg" alt="dsh-cloudoc Logo" width="72" height="72" />
  <h1>My Cloud Docs (<code>dsh-cloudoc</code>)</h1>
  <p><strong>Type <code>#</code> in DeepSeek Harness to browse, cite, and read your Tencent Docs, WPS KDocs, Feishu Docs, and DingTalk Docs (enterprise user) on demand.</strong></p>

  <p>
    <a href="#-quick-start"><strong>Quick Start</strong></a> ·
    <a href="./README_CN.md">简体中文</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/releases/latest">Latest Release</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/issues">Report Bug</a> ·
    <a href="https://github.com/sysusicily/dsh-cloudoc/discussions">Discussions</a>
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
  <img src="./assets/screenshots/en/01-mention-picker.png" alt="My Cloud Docs — Type # to browse Tencent Docs, WPS, Feishu, and DingTalk" width="100%" />
</div>

---

## ✨ Why dsh-cloudoc?

To let an AI work with a cloud document, people usually download the file and upload it to the Agent. That takes extra steps and feels clumsy. If the original changes, you have to download and upload it again. With **`dsh-cloudoc`**, you pick the cloud document in chat and hand it to the AI:

- ⚡ **Type `#` to pick a document**: A document list opens in the composer. Search or browse folders, then insert a clickable citation that opens the original. Up to 8 documents per message.
- 🪪 **Connect the docs you already use**: Tencent Docs, WPS KDocs, Feishu Docs, and DingTalk Docs for existing enterprise users. AI Guided Setup walks you through login.
- 📄 **Read the body only when needed**: Sending a message attaches the citation. The AI reads the content when it actually needs it, and can read it in sections. After the original changes, the next read gets the latest version.
- 🛡️ **Official APIs, credentials stay local**: No third-party relay. Login details stay on your machine. If requests come too fast, it slows down automatically and shows Feishu free-quota usage.

```mermaid
flowchart LR
    C["Type # in the composer"] --> P["Search or browse cloud docs"]
    P --> CH["Insert a clickable citation"]
    CH --> T["AI reads the body when needed"]
    T --> D1["Tencent Docs"]
    T --> D2["WPS KDocs"]
    T --> D3["Feishu Docs"]
    T --> D4["DingTalk Docs"]
```

---

## 📸 Screenshots

<div align="center">
  <img src="./assets/screenshots/en/02-settings-page.png" alt="My Cloud Docs — Settings page for Tencent Docs, WPS KDocs, Feishu Docs, and DingTalk Docs" width="100%" />
  <p><sub><strong>My Cloud Docs Settings</strong> — AI Guided or manual setup for Tencent Docs, WPS KDocs, Feishu Docs, and DingTalk Docs, with masked credentials, live directory test, CLI version checks, and Feishu monthly quota tracking</sub></p>
</div>

---

## 📊 Comparison

| Capability | `dsh-cloudoc` | Download & Upload | Enterprise Connectors | Full-Sync RAG Pipelines |
| :--- | :---: | :---: | :---: | :---: |
| **Account requirement** | ✅ Tencent / WPS personal; Feishu free team; DingTalk existing enterprise | ✅ | ❌ Often needs org admin | ⚠️ Complex OAuth |
| **Native `#` picker + clickable citation** | ✅ Search, folders, and keyboard nav | ❌ Window switching | ❌ URL-only commands | ❌ Blind top-k retrieval |
| **Read only when needed** | ✅ Citation first, body on demand | ❌ Uploads the whole file | ⚠️ Often dumps full page | ⚠️ Chunking breaks tables |
| **Built-in AI Guided Setup** | ✅ Agent installs CLI and opens login | — | ❌ Long admin docs | ❌ Vector DB + cron sync |
| **Local official bridges** | ✅ Official MCP/CLI, credentials stay on device | ✅ | ❌ Cloud relay server | ❌ External vector DB |
| **Rate-limit and quota guard** | ✅ Cache, backoff, and Feishu quota tracking | — | ⚠️ Basic | ⚠️ Heavy crawl usage |

---

## 🚀 Quick Start

> **New to DeepSeek Harness?** Launch a zero-install Web workbench first with `npx @deepseek-ai/dsh web` (Node.js ≥ 20). Always install via `dsh plugin add` (or DSH UI **Plugins → Add Plugin**).

### Option 1: Install from npm (Recommended — supports version list & updates in DSH UI)
1. Open **Plugins → Add Plugin** in the DSH left sidebar.
2. Search/enter `@sysusicily/dsh-cloudoc` (recommended; unscoped `dsh-cloudoc` also works) and click **Install**.
   Or install via CLI:
   ```bash
   # 1. Install by package name into DeepSeek Harness (unscoped `dsh-cloudoc` also works)
   dsh plugin --profile web add @sysusicily/dsh-cloudoc

   # 2. Launch DSH Web (or restart DSH Desktop)
   dsh web
   ```
3. Open **My Cloud Docs** in the sidebar → run **AI Guided Setup**, then type `#` in any chat!

### Option 2: Direct Release Install (no Git required)
1. Open **Plugins → Add Plugin** in the DSH left sidebar.
2. Paste the latest Release `.tgz` URL (works on Windows & macOS without local Git) and click **Install**:
   ```text
   https://github.com/sysusicily/dsh-cloudoc/releases/latest/download/dsh-cloudoc.tgz
   ```
   Or install via CLI:
   ```bash
   dsh plugin --profile web add https://github.com/sysusicily/dsh-cloudoc/releases/latest/download/dsh-cloudoc.tgz
   ```

> You can also download `dsh-cloudoc-0.1.1.tgz` from the [Releases](https://github.com/sysusicily/dsh-cloudoc/releases) page and install it from a local file path.

### Option 3: Direct GitHub Install (requires Git, prebuilt `lib/` included)
```bash
dsh plugin --profile web add github:sysusicily/dsh-cloudoc
```
Or paste `https://github.com/sysusicily/dsh-cloudoc` in **Plugins → Add Plugin**.

### Option 4: From Source (Local Development)
```bash
git clone https://github.com/sysusicily/dsh-cloudoc.git
cd dsh-cloudoc
pnpm install && pnpm build
dsh plugin --profile web add "$(pwd)"
```

---

## 🔗 4-Platform Setup

Open **My Cloud Docs** in the left sidebar to see `X / 4` connection progress. Every platform supports **AI Guided Setup** (the Agent walks you through login) or manual setup on the same page:

| Platform | Official Bridge | Enterprise Requirement | Setup Overview | Optional Env Overrides |
| :--- | :--- | :---: | :--- | :--- |
| **Tencent Docs (腾讯文档)** | Remote Streamable HTTP MCP (`https://docs.qq.com/openapi/mcp`) | Personal (No license) | Generate a personal token at [docs.qq.com/open/auth/mcp.html](https://docs.qq.com/open/auth/mcp.html) with QQ/WeChat and paste it in Settings (raw token in `Authorization`, no `Bearer` prefix) | `DSH_CLOUDOC_QQDOCS_TOKEN`, `TENCENT_DOCS_TOKEN` |
| **WPS KDocs (金山文档)** | Official `kdocs-cli` (OS Keychain) | Personal (No license) | One-click install `kdocs-cli` in Settings → click **Browser Login WPS** | — (reuses OS Keychain) |
| **Feishu Docs (飞书文档)** | Free Team Self-Built App + Official `lark-cli` (`user_access_token`) | Free 1-person team | Switch to a free **team** identity (pure personal accounts are blocked by policy), create a self-built app at [open.feishu.cn/app](https://open.feishu.cn/app) with redirect `http://localhost:3000/callback`, grant `drive:drive:readonly` (optional `wiki:wiki:readonly`, `search:docs:read`), publish, save `App ID / Secret`, and click **Browser Login Feishu** | `DSH_CLOUDOC_FEISHU_APP_ID`, `DSH_CLOUDOC_FEISHU_APP_SECRET` |
| **DingTalk Docs (钉钉文档)** | Official `dws` CLI (`dingtalk-workspace-cli`, user OAuth) | Existing Enterprise | Requires an existing DingTalk enterprise identity with admin **CLI 访问管理** enabled at [open-dev.dingtalk.com](https://open-dev.dingtalk.com/) (does **not** guide enterprise creation). One-click install `dws` → browser OAuth login → select target enterprise profile (`--profile <corpId:userId>` isolated per invocation without altering terminal defaults). Supports `.adoc`, `.axls`, `.able`, `.amind`, `.adraw`, text/code, and `.docx`/`.xlsx`/`.pptx`. | `DSH_CLOUDOC_DINGTALK_PROFILE`, `DSH_CLOUDOC_DINGTALK_CLI_PATH` |

---

## 🔒 Privacy, Security & Architecture

- **Credentials stay local**: Tokens and app secrets live in `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json` (or `<profileDir>/dsh-cloudoc/dsh-cloudoc.json`) with `0600` permissions. The UI and logs only show masked summaries. WPS and DingTalk reuse the official CLI login state on this machine.
- **No shell injection**: Local CLIs run through `execFile(..., { shell: false })` with argument arrays.
- **Keyboard and small screens**: The picker supports `↑` `↓` `Enter` `←` `Esc`, and the layout tightens below `680px`.

<details>
<summary><strong>🏗️ Project Structure, Development, Uninstall & Publishing</strong></summary>

```text
dsh-cloudoc/
├── src/
│   ├── shared/protocol.ts             # Unified CloudocNode / Citation / RPC / Settings & redaction
│   ├── host/                          # Cordis entry, RPC, multi-provider service, TTL cache, 0600 config, HTTP MCP client, pre-step hook, tools & 4 adapters
│   └── shell/                         # Native `#` overlay, mention picker, AI guided/manual settings page & zh/en locales
├── tests/                             # Vitest unit & happy-dom UI interaction tests
└── scripts/                           # build.mjs, dev-web.sh, publish-npm.sh & publish-dsh-market.sh
```

```bash
# Development & tests (Node >= 20, pnpm >= 10)
pnpm typecheck && pnpm test && pnpm build

# One-command dev loop (copy .env.example to .env and set DSH_REPO_DIR first)
cp .env.example .env && pnpm run dev:web

# Uninstall
dsh plugin --profile <profile> remove @sysusicily/dsh-cloudoc

# Publish to npm (auto-bumps patch version, typechecks, tests, builds, and dual-publishes scoped + unscoped)
./scripts/publish-npm.sh

# Publish to dsh-market (requires gh auth login)
pnpm run publish:dsh-market:dry
pnpm run publish:dsh-market
```

</details>

---

## 🗺️ Roadmap

- [x] Adapters for Tencent Docs, WPS KDocs, Feishu Docs & DingTalk Docs (enterprise user via `dws` CLI)
- [x] Native `#` picker with keyboard nav & clickable citations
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
