import { CloudocUpstreamError, execFileSafe, } from '../provider.js';
export const LARK_CLI_INSTALL_COMMAND = 'npx @larksuite/cli@latest install && lark-cli auth login --recommend';
export const FEISHU_FREE_MONTHLY_QUOTA = 10_000;
function mapFeishuKind(rawType) {
    const s = String(rawType ?? '').toLowerCase();
    if (s === 'folder')
        return 'folder';
    if (s === 'sheet' || s === 'bitable')
        return 'sheet';
    if (s === 'slides' || s === 'slide')
        return 'slide';
    if (s === 'wiki')
        return 'wiki';
    if (s === 'docx' || s === 'doc' || s === 'mindnote' || s === 'file')
        return 'doc';
    return 'other';
}
function parseTimestamp(val) {
    if (typeof val === 'number' && Number.isFinite(val)) {
        return val < 10_000_000_000 ? val * 1000 : val;
    }
    if (typeof val === 'string' && val.trim().length > 0) {
        const num = Number(val);
        if (Number.isFinite(num))
            return num < 10_000_000_000 ? num * 1000 : num;
        const parsed = Date.parse(val);
        if (!Number.isNaN(parsed))
            return parsed;
    }
    return undefined;
}
function parseJson(raw) {
    const trimmed = raw.trim();
    if (!trimmed)
        return {};
    try {
        return JSON.parse(trimmed);
    }
    catch {
        return trimmed;
    }
}
function extractFiles(payload) {
    if (Array.isArray(payload)) {
        return { rows: payload.filter((x) => !!x && typeof x === 'object') };
    }
    if (!payload || typeof payload !== 'object')
        return { rows: [] };
    const obj = payload;
    const data = (obj.data && typeof obj.data === 'object' ? obj.data : obj);
    const list = data.files ?? data.items ?? data.docs_entities ?? data.spaces ?? obj.files ?? obj.items ?? [];
    const rows = Array.isArray(list)
        ? list.filter((x) => !!x && typeof x === 'object')
        : [];
    const cursorRaw = data.next_page_token ?? data.page_token;
    const nextCursor = typeof cursorRaw === 'string' && cursorRaw.length > 0 ? cursorRaw : undefined;
    return { rows, nextCursor };
}
function normalizeFeishuNode(row, fallbackParentId, forcedKind) {
    const idRaw = row.token ?? row.docs_token ?? row.node_token ?? row.space_id ?? row.id;
    if (typeof idRaw !== 'string' && typeof idRaw !== 'number')
        return null;
    const id = String(idRaw).trim();
    if (!id)
        return null;
    const titleRaw = row.name ?? row.title ?? id;
    const title = String(titleRaw).trim() || id;
    const kind = forcedKind ?? mapFeishuKind(row.type ?? row.docs_type ?? row.obj_type);
    const parentRaw = row.parent_token ?? row.parent_node_token ?? fallbackParentId;
    const parentId = typeof parentRaw === 'string' && parentRaw.trim().length > 0 ? parentRaw.trim() : null;
    const urlRaw = row.url ?? row.web_url;
    const pathRaw = row.path ?? row.space_name;
    return {
        provider: 'feishu',
        id,
        parentId,
        kind,
        title,
        url: typeof urlRaw === 'string' && urlRaw.length > 0 ? urlRaw : undefined,
        updatedAt: parseTimestamp(row.modified_time ?? row.edited_time ?? row.updated_at ?? row.created_time),
        pathLabel: typeof pathRaw === 'string' && pathRaw.length > 0 ? pathRaw : undefined,
    };
}
/**
 * Feishu personal edition BYO adapter backed by official `lark-cli` (`larksuite/cli`)
 * using `user_access_token` mode (no business license required).
 */
export class FeishuPersonalAdapter {
    id = 'feishu';
    configStore;
    execFile;
    timeoutMs;
    monthlyCallCount;
    constructor(options) {
        this.configStore = options.configStore;
        this.execFile = options.execFile ?? execFileSafe;
        this.timeoutMs = options.timeoutMs ?? 20_000;
        if (options.initialMonthlyCalls !== undefined && options.initialMonthlyCalls > 0) {
            const existing = this.configStore.getFeishuMonthlyCalls();
            if (existing < options.initialMonthlyCalls) {
                this.configStore.incrementFeishuMonthlyCalls(options.initialMonthlyCalls - existing);
            }
        }
        this.monthlyCallCount = this.configStore.getFeishuMonthlyCalls();
    }
    getCacheTtlMs() {
        return this.configStore.getEffectiveConfig().feishu.cacheTtlMinutes * 60 * 1000;
    }
    getMonthlyCallCount() {
        this.monthlyCallCount = this.configStore.getFeishuMonthlyCalls();
        return this.monthlyCallCount;
    }
    buildEnv() {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        return {
            ...process.env,
            ...(cfg.appId ? { LARK_APP_ID: cfg.appId, FEISHU_APP_ID: cfg.appId } : {}),
            ...(cfg.appSecret ? { LARK_APP_SECRET: cfg.appSecret, FEISHU_APP_SECRET: cfg.appSecret } : {}),
        };
    }
    async runLarkCli(args) {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        const cliPath = cfg.cliPath || 'lark-cli';
        this.monthlyCallCount = this.configStore.incrementFeishuMonthlyCalls(1);
        try {
            const res = await this.execFile(cliPath, args, {
                timeoutMs: this.timeoutMs,
                env: this.buildEnv(),
            });
            if (res.exitCode !== 0) {
                const errText = (res.stderr || res.stdout || `lark-cli exited with code ${res.exitCode}`).trim();
                const lower = errText.toLowerCase();
                if (lower.includes('401') || lower.includes('unauth') || lower.includes('token') || lower.includes('login')) {
                    throw new CloudocUpstreamError({
                        provider: 'feishu',
                        code: 'unauthenticated',
                        message: errText,
                    });
                }
                if (lower.includes('429') || lower.includes('quota') || lower.includes('rate') || lower.includes('frequency')) {
                    throw new CloudocUpstreamError({
                        provider: 'feishu',
                        code: 'rate_limited',
                        message: errText,
                    });
                }
                throw new CloudocUpstreamError({
                    provider: 'feishu',
                    code: 'upstream_error',
                    message: errText,
                });
            }
            return parseJson(res.stdout);
        }
        catch (error) {
            if (error instanceof CloudocUpstreamError)
                throw error;
            const code = error?.code;
            if (code === 'ENOENT') {
                throw new CloudocUpstreamError({
                    provider: 'feishu',
                    code: 'missing_cli',
                    message: `lark-cli not found at "${cliPath}". Install @larksuite/cli and run \`lark-cli auth login --recommend\`.`,
                });
            }
            throw new CloudocUpstreamError({
                provider: 'feishu',
                code: 'upstream_error',
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }
    async installCli() {
        try {
            const res = await this.execFile('npx', ['-y', '@larksuite/cli@latest', 'install'], {
                timeoutMs: 180_000,
                env: this.buildEnv(),
            });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'lark-cli 安装失败。').trim() };
            }
            return { ok: true, message: 'lark-cli 安装成功，现在可以点击「浏览器登录飞书」完成个人账号授权。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async loginCli() {
        const cliPath = this.configStore.getEffectiveConfig().feishu.cliPath || 'lark-cli';
        try {
            const res = await this.execFile(cliPath, ['auth', 'login', '--recommend'], {
                timeoutMs: 300_000,
                env: this.buildEnv(),
            });
            if (res.exitCode !== 0) {
                return {
                    ok: false,
                    message: (res.stderr || res.stdout || 'lark-cli auth login failed').trim(),
                };
            }
            return { ok: true, message: '飞书个人账号（user_access_token）授权成功。' };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    ok: false,
                    message: `未检测到 ${cliPath}，请先运行 npx @larksuite/cli@latest install 安装后再登录。`,
                };
            }
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async logoutCli() {
        const cliPath = this.configStore.getEffectiveConfig().feishu.cliPath || 'lark-cli';
        try {
            const res = await this.execFile(cliPath, ['auth', 'logout'], {
                timeoutMs: 10_000,
                env: this.buildEnv(),
            });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'lark-cli auth logout failed').trim() };
            }
            return { ok: true, message: '已退出飞书 CLI 登录态。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async upgradeCli() {
        try {
            const res = await this.execFile('npx', ['-y', '@larksuite/cli@latest', 'install'], {
                timeoutMs: 120_000,
                env: this.buildEnv(),
            });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'lark-cli upgrade failed').trim() };
            }
            return { ok: true, message: 'lark-cli 已更新至最新版本。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async probe() {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        const now = Date.now();
        const monthlyCalls = this.getMonthlyCallCount();
        const quotaWarning = monthlyCalls >= FEISHU_FREE_MONTHLY_QUOTA * 0.8;
        const quotaHint = `免费版约 ${FEISHU_FREE_MONTHLY_QUOTA.toLocaleString()} 次/月（本月已用 ${monthlyCalls} 次 · ${cfg.cacheTtlMinutes} 分钟缓存）`;
        try {
            const res = await this.execFile(cfg.cliPath || 'lark-cli', ['auth', 'status', '--json', '--verify'], {
                timeoutMs: 8_000,
                env: this.buildEnv(),
            });
            const parsed = parseJson(res.stdout);
            const ok = res.exitCode === 0 && (parsed?.authenticated === true || parsed?.logged_in === true);
            if (ok) {
                return {
                    provider: 'feishu',
                    state: 'connected',
                    transport: 'lark-cli (user_access_token)',
                    accountLabel: parsed.user || parsed.name || '飞书个人账号 (BYO)',
                    quotaHint,
                    quotaWarning,
                    installCommand: LARK_CLI_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            if (!cfg.appId || !cfg.appSecret) {
                return {
                    provider: 'feishu',
                    state: 'unconfigured',
                    transport: 'lark-cli (BYO)',
                    quotaHint,
                    quotaWarning,
                    message: '请填写个人免费自建应用 App ID / App Secret，并执行 `lark-cli auth login --recommend` 授权。',
                    actionUrl: 'https://open.feishu.cn/app',
                    installCommand: LARK_CLI_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            return {
                provider: 'feishu',
                state: 'unauthenticated',
                transport: 'lark-cli (BYO)',
                quotaHint,
                quotaWarning,
                message: '未检测到有效的 user_access_token，请在终端执行 `lark-cli auth login --recommend`。',
                actionUrl: 'https://open.feishu.cn/app',
                installCommand: LARK_CLI_INSTALL_COMMAND,
                checkedAt: Date.now(),
            };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                const hasCreds = cfg.appId.length > 0 && cfg.appSecret.length > 0;
                return {
                    provider: 'feishu',
                    state: hasCreds ? 'missing_cli' : 'unconfigured',
                    transport: 'lark-cli (BYO)',
                    quotaHint,
                    quotaWarning,
                    message: hasCreds
                        ? '未检测到本地 lark-cli，请先安装并执行 user_access_token 登录。'
                        : '请创建飞书个人免费自建应用（无需营业执照）并安装 lark-cli 完成登录。',
                    actionUrl: 'https://open.feishu.cn/app',
                    installCommand: LARK_CLI_INSTALL_COMMAND,
                    checkedAt: now,
                };
            }
            return {
                provider: 'feishu',
                state: 'error',
                transport: 'lark-cli (BYO)',
                quotaHint,
                quotaWarning,
                message: error instanceof Error ? error.message : String(error),
                actionUrl: 'https://open.feishu.cn/app',
                installCommand: LARK_CLI_INSTALL_COMMAND,
                checkedAt: now,
            };
        }
    }
    async listChildren(options) {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        const args = ['drive', 'files', 'list', '--json', '--page-size', '50'];
        if (options.parentId) {
            args.push('--folder-token', options.parentId);
        }
        if (options.cursor) {
            args.push('--page-token', options.cursor);
        }
        const raw = await this.runLarkCli(args);
        const { rows, nextCursor } = extractFiles(raw);
        const items = rows
            .map((row) => normalizeFeishuNode(row, options.parentId ?? null))
            .filter((n) => n !== null);
        // Optionally include personal Wiki spaces at root; gracefully degrade if wiki:wiki.readonly is missing
        if (!options.parentId && options.view === 'my_docs' && cfg.enableWiki) {
            try {
                const wikiRaw = await this.runLarkCli(['wiki', 'spaces', 'list', '--json', '--page-size', '20']);
                const { rows: wikiRows } = extractFiles(wikiRaw);
                for (const wRow of wikiRows) {
                    const node = normalizeFeishuNode(wRow, null, 'wiki');
                    if (node)
                        items.push(node);
                }
            }
            catch {
                // Graceful degradation when wiki:wiki.readonly permission is not granted
            }
        }
        return { items, nextCursor };
    }
    async search(options) {
        const raw = await this.runLarkCli(['drive', 'files', 'search', '--query', options.query, '--json']);
        const { rows, nextCursor } = extractFiles(raw);
        return {
            items: rows.map((row) => normalizeFeishuNode(row, null)).filter((n) => n !== null),
            nextCursor,
        };
    }
    async readContent(request) {
        const raw = await this.runLarkCli(['docx', 'read', request.id, '--format', 'markdown', '--json']);
        let content = '';
        let title;
        if (typeof raw === 'string') {
            content = raw;
        }
        else if (raw && typeof raw === 'object') {
            const obj = raw;
            const data = (obj.data && typeof obj.data === 'object' ? obj.data : obj);
            const text = data.markdown ?? data.content ?? data.text;
            content = typeof text === 'string' ? text : JSON.stringify(data, null, 2);
            if (typeof data.title === 'string')
                title = data.title;
        }
        return {
            provider: 'feishu',
            id: request.id,
            title,
            url: request.url,
            format: 'markdown',
            content,
            truncated: false,
            totalChars: content.length,
        };
    }
}
//# sourceMappingURL=feishu-personal.js.map