# dsh-cloudoc

[简体中文](./README.md) | **English**

> License: [Apache-2.0](./LICENSE) · Node.js `>= 20` · pnpm `>= 10` · `deepseek-harness >= 0.2.2-rc.5`

`dsh-cloudoc` (`@sysusicily/dsh-cloudoc`) is a standalone **deepseek-harness (`dsh`)** plugin. Type `#` in the native DSH composer to open the three-column **My Cloud Docs** panel, then browse or search **Tencent Docs**, **WPS KDocs**, and **Feishu Docs**. Selecting a file inserts a native DSH reference chip (the same kind used by `@file`); clicking the chip opens the original document, and the Agent reads the body on demand through `read_cloudoc`. The `#` trigger works alongside DSH's built-in `@` file/session mentions.

---

## Features

- **No business license required**: Tencent Docs and WPS use official personal MCP / CLI bridges. Feishu uses a free self-built app under a personal **team** identity plus official `lark-cli`.
- **Native composer `#` three-column panel**:
  - **Left Quick-View Rail**: My Docs / Recent / Starred / Shared
  - **Center Browser & Search**: Platform tabs, file-type filter pills, folder breadcrumb drill-down, keyword highlighting, 300ms debounce with `requestSeq` race protection, and CJK IME `isComposing` guard
  - **Right Metadata Preview Pane**: Document type, path, last updated time, ID, plus one-click *Cite in conversation*, *Open folder*, and *Open original* actions
  - **Responsive & Accessible**: Collapses side panes below `680px`; full ARIA `combobox` / `listbox` / `aria-live` semantics and keyboard navigation (`↑`, `↓`, `Enter`, `←`, `Esc`)
- **Native reference chips**: Selecting a document replaces the `#query` token with a DSH `ReferenceChip` (same family as `+` / `@file`), deduplicated by `provider:id`, up to 8 per message. Clicking a chip opens the original cloud document.
- **In-plugin My Cloud Docs setup page**: Sidebar view with `X / 3` connection progress. Each platform offers **AI guided setup** or **manual setup**, plus one-click CLI install, system-browser login, live directory test, CLI upgrade / MCP refresh, and a silent 24-hour update check.
- **Lightweight citations + on-demand reading**: Sending a message injects a lightweight citation block via `agent/pre-step`. The Agent calls `read_cloudoc` only when the body is needed. By default the tool returns the full document; `offset` and `maxChars` enable segmented reads.
- **Quota protection & resilient caching**: Lazy per-folder loading, configurable TTL cache, HTTP 429 exponential backoff, stale-while-error fallback banner with retry, and persistent `YYYY-MM` quota tracking for Feishu's free tier.

---

## Installation

### Install directly from GitHub into `deepseek-harness`

```bash
dsh plugin --profile web add https://github.com/sysusicily/dsh-cloudoc
```

### Install from a local checkout (Development)

```bash
pnpm install && pnpm build
dsh plugin --profile web add /path/to/dsh-cloudoc
```

Restart `dsh` after installation and open the **My Cloud Docs** icon in the left sidebar to enter the setup page.

---

## Platform Setup

Every setup step is guided inside the plugin's **My Cloud Docs** settings panel (with optional environment variable overrides). Each platform can use **AI guided setup** (the Agent calls `configure_cloudoc` and opens the system browser) or the manual steps below.

| Platform | Official Bridge | No Business License | Setup Overview | Env Overrides (Optional) |
| :--- | :--- | :---: | :--- | :--- |
| **Tencent Docs** | Remote Streamable HTTP MCP (`https://docs.qq.com/openapi/mcp`) | ✅ | Generate a personal token at [docs.qq.com/open/auth/mcp.html](https://docs.qq.com/open/auth/mcp.html) using personal QQ/WeChat and paste it in Settings (raw token in `Authorization` header, no `Bearer` prefix) | `DSH_CLOUDOC_QQDOCS_TOKEN` or `TENCENT_DOCS_TOKEN` |
| **WPS KDocs** | Official `kdocs-cli` (OS Keychain) | ✅ | Install `kdocs-cli` and click **Browser Login WPS** in Settings | — (OS Keychain) |
| **Feishu Docs** | Free team self-built app + official `lark-cli` (`user_access_token`) | ✅ | Switch to a free **team** identity first (pure personal accounts are blocked by policy), create an app at [open.feishu.cn/app](https://open.feishu.cn/app), add redirect URL `http://localhost:3000/callback`, grant `drive:drive:readonly` (optional `wiki:wiki:readonly`, `search:docs:read`) and publish, then save `App ID / Secret` and click **Browser Login Feishu** for minimal read-only OAuth | `DSH_CLOUDOC_FEISHU_APP_ID`, `DSH_CLOUDOC_FEISHU_APP_SECRET` |

---

## Architecture

```text
dsh-cloudoc/
├── src/
│   ├── shared/
│   │   └── protocol.ts                # Unified CloudocNode / Citation / RPC / Settings types & redaction
│   ├── host/
│   │   ├── index.ts                   # Cordis Host entry point
│   │   ├── remote.ts                  # Typert Remote RPC service (remote.cloudoc)
│   │   ├── service.ts                 # Multi-provider routing, failure isolation, 429 backoff, setup actions
│   │   ├── cache.ts                   # TTL + stale-while-error cache
│   │   ├── config.ts                  # 0600 local store, env overrides, persistent Feishu monthly quota
│   │   ├── mcp-client.ts              # Shared Streamable HTTP MCP client (JSON + SSE)
│   │   ├── context.ts                 # agent/pre-step session citation context injector
│   │   ├── updates.ts                 # CLI / MCP version and capability-change checks
│   │   ├── tool.ts                    # read_cloudoc / configure_cloudoc Agent Tools
│   │   └── adapters/
│   │       ├── qqdocs-mcp.ts          # Tencent Docs remote MCP adapter
│   │       ├── wps-kdocs.ts           # WPS kdocs-cli / Skill Hub MCP adapter
│   │       └── feishu-personal.ts     # Feishu team BYO app + lark-cli adapter
│   └── shell/
│       ├── index.ts                   # DSH Shell entry (sidebar.panellist / main / conversation.input.overlay)
│       ├── CloudocNativeOverlay.tsx   # Native composer `#` listener and ReferenceChip insertion
│       ├── CloudocMentionPopover.tsx  # Three-column My Cloud Docs popover & full state views
│       ├── CloudocSettingsPage.tsx    # AI guided / manual setup, login, live directory test, upgrades
│       ├── setup-prompts.ts           # AI guided setup prompts
│       ├── remote.ts                  # Typert client RPC contribution descriptors
│       ├── slots.ts                   # DSH UI slot declarations
│       └── locales.ts / i18n.ts       # Bilingual zh/en dictionaries
├── locale/                            # Plugin metadata dictionaries
├── scripts/
│   ├── build.mjs                      # Parallel tsc (Host) + tsdown (Browser Client) build
│   ├── dev-web.sh                     # Build, install into the DSH web profile if needed, start local web
│   └── publish-dsh-market.sh          # Build, push lib/, add dsh-plugin topic & open awesome-dsh-plugin PR
├── tests/                             # Vitest unit tests & happy-dom UI interaction tests
├── cordis.patch.yml                   # DSH bundle patch manifest
└── package.json
```

---

## Development Commands

Requirements: Node.js `>= 20`, pnpm `>= 10`.

```bash
# Install dependencies
pnpm install

# Type-check with TypeScript (no emit)
pnpm typecheck

# Run all unit & UI interaction tests
pnpm test

# Watch mode for tests
pnpm test:watch

# Build Host (lib/host) and Web Client bundle (lib/client/index.js)
pnpm build

# One-command dev loop: build plugin + install into DSH web profile (skipped if already latest) + start local DSH web
# Copy .env.example to .env and configure DSH_REPO_DIR first
cp .env.example .env
pnpm run dev:web

# Remove build output and incremental cache
pnpm clean
```

---

## Publishing to dsh-market

`dsh-market` indexes plugins from [`awesome-dsh-plugin/awesome-dsh-plugin`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin). Before publishing, ensure:

1. The GitHub repository is **public**, on default branch `main`, and at least **1 day old**.
2. All source changes are committed and pushed to `origin/main` (the publish script only commits `lib/`).
3. You are signed in with GitHub CLI (`gh auth login`).

### Dry Run (No Commit, Push, or PR)

```bash
pnpm run publish:dsh-market:dry
# or
bash scripts/publish-dsh-market.sh --dry-run
```

### Publish to dsh-market

```bash
pnpm run publish:dsh-market
# or
bash scripts/publish-dsh-market.sh
```

The script automatically:
1. Validates `package.json` (`dsh.bundle.patch`), `cordis.patch.yml`, git state, and repo visibility/age;
2. Runs `pnpm typecheck`, `pnpm test`, and `pnpm build` to verify `lib/host/index.js` and `lib/client/index.js`;
3. Commits updated `lib/` artifacts and pushes `origin/main`;
4. Adds the `dsh-plugin` topic to the repository;
5. Forks `awesome-dsh-plugin/awesome-dsh-plugin`, writes `data/plugins/sysusicily__dsh-cloudoc.yml`, and opens the catalog PR (indexed by `dsh-market` typically within one day of merge).

---

## Privacy & Security

- Zero hardcoded credentials or secrets anywhere in the repository or build artifacts.
- Local config defaults to `~/.dsh/plugins/dsh-cloudoc/dsh-cloudoc.json` with `0600` permissions. When DSH provides a profile directory, the file is stored under that profile's `dsh-cloudoc/dsh-cloudoc.json`. RPC responses and logs only expose masked summaries. WPS CLI mode relies directly on the OS Keychain.
- All local CLI invocations use `execFile(..., { shell: false })` argument arrays to prevent shell command injection.

---

## License

Licensed under the [Apache License 2.0](./LICENSE).
