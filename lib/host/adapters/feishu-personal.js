import { chmodSync, existsSync } from 'node:fs';
import { CloudocUpstreamError, execFileSafe, resolveCliBinary, } from '../provider.js';
export const LARK_CLI_INSTALL_COMMAND = 'npm install -g @larksuite/cli@latest';
export const FEISHU_MINIMAL_DRIVE_SCOPE = 'drive:drive:readonly';
export const FEISHU_MINIMAL_WIKI_SCOPES = 'drive:drive:readonly wiki:wiki:readonly wiki:space:retrieve';
export const FEISHU_FREE_MONTHLY_QUOTA = 10_000;
const FEISHU_PERSONAL_POLICY_HINT = '飞书平台安全策略拦截（21001）：纯个人版（豆包）账号无法直接授权自建应用。请先在飞书免费创建一个「企业/团队」（无需营业执照，个人自动成为管理员），再在该团队下创建自建应用并重新授权。';
function formatLarkCliError(rawText) {
    const parsed = parseJson(rawText);
    const errObj = typeof parsed === 'object' && parsed !== null ? parsed.error : undefined;
    const code = errObj?.code;
    const subtype = String(errObj?.subtype ?? '').toLowerCase();
    const baseMessage = (errObj?.message || rawText).trim();
    const lower = `${baseMessage} ${rawText}`.toLowerCase();
    const isPolicyBlocked = code === 21001 ||
        code === '21001' ||
        code === 20087 ||
        code === '20087' ||
        lower.includes('21001') ||
        lower.includes('data security policy') ||
        lower.includes('platform policy');
    if (isPolicyBlocked) {
        return {
            message: FEISHU_PERSONAL_POLICY_HINT,
            isPolicyBlocked: true,
            isMissingScope: false,
            isAuthError: true,
            isRateLimited: false,
        };
    }
    const isMissingScope = subtype === 'missing_scope' || lower.includes('missing required scope');
    if (isMissingScope) {
        const scopes = Array.isArray(errObj?.missing_scopes) && errObj.missing_scopes.length > 0
            ? errObj.missing_scopes.join(', ')
            : '';
        return {
            message: scopes
                ? `飞书缺少只读权限（${scopes}），请在飞书开放平台开通对应权限并发布版本后重新登录授权。`
                : `飞书缺少只读权限：${baseMessage}`,
            isPolicyBlocked: false,
            isMissingScope: true,
            isAuthError: true,
            isRateLimited: false,
        };
    }
    const isRateLimited = lower.includes('429') || lower.includes('quota') || lower.includes('rate') || lower.includes('frequency');
    const isAuthError = lower.includes('401') ||
        lower.includes('unauth') ||
        lower.includes('token') ||
        lower.includes('login') ||
        subtype === 'not_logged_in';
    return {
        message: baseMessage,
        isPolicyBlocked: false,
        isMissingScope: false,
        isAuthError,
        isRateLimited,
    };
}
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
                const rawErr = (res.stderr || res.stdout || `lark-cli exited with code ${res.exitCode}`).trim();
                const classified = formatLarkCliError(rawErr);
                if (classified.isAuthError) {
                    throw new CloudocUpstreamError({
                        provider: 'feishu',
                        code: 'unauthenticated',
                        message: classified.message,
                        actionUrl: 'https://open.feishu.cn/app',
                    });
                }
                if (classified.isRateLimited) {
                    throw new CloudocUpstreamError({
                        provider: 'feishu',
                        code: 'rate_limited',
                        message: classified.message,
                    });
                }
                throw new CloudocUpstreamError({
                    provider: 'feishu',
                    code: 'upstream_error',
                    message: classified.message,
                });
            }
            const parsed = parseJson(res.stdout);
            if (parsed && typeof parsed === 'object' && parsed.ok === false) {
                const classified = formatLarkCliError(res.stdout);
                throw new CloudocUpstreamError({
                    provider: 'feishu',
                    code: classified.isAuthError ? 'unauthenticated' : classified.isRateLimited ? 'rate_limited' : 'upstream_error',
                    message: classified.message,
                    actionUrl: classified.isAuthError ? 'https://open.feishu.cn/app' : undefined,
                });
            }
            return parsed;
        }
        catch (error) {
            if (error instanceof CloudocUpstreamError)
                throw error;
            const code = error?.code;
            if (code === 'ENOENT') {
                throw new CloudocUpstreamError({
                    provider: 'feishu',
                    code: 'missing_cli',
                    message: `未检测到本地 lark-cli（"${cliPath}"），请先点击安装按钮或执行 npx @larksuite/cli@latest install。`,
                });
            }
            throw new CloudocUpstreamError({
                provider: 'feishu',
                code: 'upstream_error',
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }
    ensureExecutablePermission(cliPath) {
        if (process.platform === 'win32')
            return;
        try {
            const resolved = resolveCliBinary(cliPath);
            if (existsSync(resolved.binary)) {
                chmodSync(resolved.binary, 0o755);
            }
        }
        catch {
            // Ignore read-only system paths
        }
    }
    async installCli() {
        try {
            const res = await this.execFile('npm', ['install', '-g', '@larksuite/cli@latest'], {
                timeoutMs: 180_000,
                env: this.buildEnv(),
            });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'lark-cli 安装失败。').trim() };
            }
            this.ensureExecutablePermission(this.configStore.getEffectiveConfig().feishu.cliPath || 'lark-cli');
            return { ok: true, message: 'lark-cli 安装成功，现在可以点击「浏览器登录飞书」完成个人账号授权。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async syncCliAppBindingIfNeeded(cliPath) {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        if (!cfg.appId || !cfg.appSecret)
            return;
        try {
            const statusRes = await this.execFile(cliPath, ['auth', 'status', '--json'], {
                timeoutMs: 8_000,
                env: this.buildEnv(),
            });
            const parsed = parseJson(statusRes.stdout);
            if (parsed?.appId === cfg.appId)
                return;
        }
        catch {
            // Proceed to init binding below
        }
        await this.execFile(cliPath, ['config', 'init', '--app-id', cfg.appId, '--app-secret-stdin', '--brand', 'feishu', '--force-init'], {
            timeoutMs: 15_000,
            env: this.buildEnv(),
            stdin: `${cfg.appSecret}\n`,
        }).catch(() => { });
    }
    async loginCli() {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        const cliPath = cfg.cliPath || 'lark-cli';
        const preferredScope = cfg.enableWiki ? 'drive:drive:readonly wiki:wiki:readonly' : FEISHU_MINIMAL_DRIVE_SCOPE;
        try {
            await this.syncCliAppBindingIfNeeded(cliPath);
            let res = await this.execFile(cliPath, ['auth', 'login', '--scope', preferredScope], {
                timeoutMs: 300_000,
                env: this.buildEnv(),
            });
            // If wiki scope wasn't enabled in the user's app yet, gracefully retry with minimal drive-only readonly scope
            if (res.exitCode !== 0 && preferredScope !== FEISHU_MINIMAL_DRIVE_SCOPE) {
                const firstErr = (res.stderr || res.stdout || '').trim();
                const classified = formatLarkCliError(firstErr);
                if (!classified.isPolicyBlocked) {
                    res = await this.execFile(cliPath, ['auth', 'login', '--scope', FEISHU_MINIMAL_DRIVE_SCOPE], {
                        timeoutMs: 300_000,
                        env: this.buildEnv(),
                    });
                }
            }
            if (res.exitCode !== 0) {
                const rawErr = (res.stderr || res.stdout || 'lark-cli auth login failed').trim();
                return {
                    ok: false,
                    message: formatLarkCliError(rawErr).message,
                };
            }
            return { ok: true, message: '飞书个人账号（user_access_token）授权成功。' };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    ok: false,
                    message: `未检测到 ${cliPath}，请先点击「安装」或运行 npx @larksuite/cli@latest install 安装后再登录。`,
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
        const cliPath = this.configStore.getEffectiveConfig().feishu.cliPath || 'lark-cli';
        try {
            // Prefer official `lark-cli update --json` which preserves ~/.lark-cli profiles, Keychain DPoP keys, and OAuth tokens
            const selfUpdate = await this.execFile(cliPath, ['update', '--json'], {
                timeoutMs: 180_000,
                env: this.buildEnv(),
            });
            this.ensureExecutablePermission(cliPath);
            if (selfUpdate.exitCode === 0) {
                return { ok: true, message: 'lark-cli 已更新至最新版本，原有授权与登录态保持有效。' };
            }
        }
        catch {
            // Fallback to npm global upgrade below
        }
        try {
            const res = await this.execFile('npm', ['install', '-g', '@larksuite/cli@latest'], {
                timeoutMs: 180_000,
                env: this.buildEnv(),
            });
            this.ensureExecutablePermission(cliPath);
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'lark-cli upgrade failed').trim() };
            }
            return { ok: true, message: 'lark-cli 已更新至最新版本，原有授权与登录态保持有效。' };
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
            const user = parsed?.identities?.user;
            const userReady = user?.status === 'ready' &&
                user?.available === true &&
                user?.verified !== false &&
                user?.tokenStatus !== 'expired';
            const legacyOk = res.exitCode === 0 && (parsed?.authenticated === true || parsed?.logged_in === true);
            if (userReady || legacyOk) {
                return {
                    provider: 'feishu',
                    state: 'connected',
                    transport: 'lark-cli (user_access_token)',
                    accountLabel: parsed.user || parsed.name || user?.userName || '飞书个人账号 (BYO)',
                    quotaHint,
                    quotaWarning,
                    installCommand: LARK_CLI_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            const rawStatusText = `${res.stdout} ${res.stderr} ${parsed?.identities?.bot?.message ?? ''}`;
            const classified = formatLarkCliError(rawStatusText);
            if (classified.isPolicyBlocked) {
                return {
                    provider: 'feishu',
                    state: 'error',
                    transport: 'lark-cli (BYO)',
                    quotaHint,
                    quotaWarning,
                    message: classified.message,
                    actionUrl: 'https://open.feishu.cn/app',
                    installCommand: LARK_CLI_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            if (!cfg.appId && !cfg.appSecret && !parsed?.appId) {
                return {
                    provider: 'feishu',
                    state: 'unconfigured',
                    transport: 'lark-cli (BYO)',
                    quotaHint,
                    quotaWarning,
                    message: '请先在飞书免费创建「企业/团队」（免营业执照），再创建自建应用填入 App ID / App Secret 并完成只读授权。',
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
                message: '未检测到有效的个人登录态（user_access_token），请点击「浏览器登录飞书」完成只读授权。',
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
        const args = ['drive', 'files', 'list', '--as', 'user', '--json', '--page-size', '50'];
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
        // Optionally include personal Wiki spaces at root; gracefully degrade if wiki scopes are missing
        if (!options.parentId && options.view === 'my_docs' && cfg.enableWiki) {
            try {
                const wikiRaw = await this.runLarkCli(['wiki', '+space-list', '--as', 'user', '--json', '--page-size', '20']);
                const { rows: wikiRows } = extractFiles(wikiRaw);
                for (const wRow of wikiRows) {
                    const node = normalizeFeishuNode(wRow, null, 'wiki');
                    if (node)
                        items.push(node);
                }
            }
            catch {
                // Graceful degradation when wiki:space:retrieve / wiki:wiki:readonly permission is not granted
            }
        }
        return { items, nextCursor };
    }
    async search(options) {
        try {
            const raw = await this.runLarkCli(['drive', '+search', '--as', 'user', '--query', options.query, '--json']);
            const { rows, nextCursor } = extractFiles(raw);
            return {
                items: rows.map((row) => normalizeFeishuNode(row, null)).filter((n) => n !== null),
                nextCursor,
            };
        }
        catch (error) {
            // Fallback to local root listing filter when search:docs:read scope is not enabled on the user's BYO app
            if (error instanceof CloudocUpstreamError && error.message.includes('search:docs:read')) {
                const root = await this.listChildren({ parentId: null, view: 'my_docs' });
                const needle = options.query.trim().toLowerCase();
                return {
                    items: root.items.filter((item) => item.title.toLowerCase().includes(needle)),
                };
            }
            throw error;
        }
    }
    async readContent(request) {
        let raw;
        try {
            raw = await this.runLarkCli([
                'docs',
                '+fetch',
                '--as',
                'user',
                '--doc',
                request.url || request.id,
                '--doc-format',
                'markdown',
            ]);
        }
        catch (error) {
            if (error instanceof CloudocUpstreamError && error.code === 'unauthenticated') {
                throw error;
            }
            // Fallback for older lark-cli versions
            raw = await this.runLarkCli(['docx', 'read', request.id, '--format', 'markdown', '--json']);
        }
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