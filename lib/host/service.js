import { ALL_PROVIDER_IDS, DEFAULT_SEARCH_CACHE_TTL_MS, } from '../shared/protocol.js';
import { CloudocCache } from './cache.js';
import { CloudocUpstreamError, execFileSafe } from './provider.js';
import { CloudocUpdateService } from './updates.js';
const OFFICIAL_AUTH_URLS = {
    qqdocs: {
        url: 'https://docs.qq.com/open/auth/mcp.html',
        label: '腾讯文档官方 MCP 授权页',
    },
    feishu: {
        url: 'https://open.feishu.cn/app',
        label: '飞书开放平台应用控制台',
    },
};
async function defaultOpenExternalUrl(url) {
    try {
        const res = process.platform === 'darwin'
            ? await execFileSafe('open', [url], { timeoutMs: 10_000 })
            : process.platform === 'win32'
                ? await execFileSafe('cmd', ['/c', 'start', '', url], { timeoutMs: 10_000 })
                : await execFileSafe('xdg-open', [url], { timeoutMs: 10_000 });
        if (res.exitCode !== 0) {
            return { ok: false, message: (res.stderr || res.stdout || `无法自动打开浏览器（退出码 ${res.exitCode}）`).trim() };
        }
        return { ok: true };
    }
    catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
}
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function toError(provider, error) {
    if (error instanceof CloudocUpstreamError) {
        return error.toProviderError();
    }
    return {
        provider,
        code: 'upstream_error',
        message: error instanceof Error ? error.message : String(error),
    };
}
function isRetryableRateLimit(error) {
    return error instanceof CloudocUpstreamError && error.code === 'rate_limited';
}
function isStaleFallbackEligible(error) {
    if (!(error instanceof CloudocUpstreamError))
        return true;
    return error.code === 'rate_limited' || error.code === 'timeout' || error.code === 'upstream_error';
}
export class CloudocService {
    configStore;
    cache;
    updateService;
    providers = new Map();
    probeCache = new Map();
    retryDelaysMs;
    sleep;
    openExternalUrl;
    constructor(options) {
        this.configStore = options.configStore;
        const ttlMs = this.configStore.getEffectiveConfig().cacheTtlMinutes * 60 * 1000;
        this.cache = options.cache ?? new CloudocCache({ defaultTtlMs: ttlMs });
        this.updateService = options.updateService ?? new CloudocUpdateService({ configStore: this.configStore });
        this.retryDelaysMs = options.retryDelaysMs ?? [150, 400];
        this.sleep = options.sleep ?? defaultSleep;
        this.openExternalUrl = options.openExternalUrl ?? defaultOpenExternalUrl;
        for (const provider of options.providers ?? []) {
            this.registerProvider(provider);
        }
    }
    async checkUpdates(force = false) {
        return this.updateService.checkAll(force);
    }
    registerProvider(provider) {
        this.providers.set(provider.id, provider);
    }
    getProvider(id) {
        return this.providers.get(id);
    }
    getPublicSettings() {
        return this.configStore.getPublicSettings();
    }
    saveSettings(input) {
        const updated = this.configStore.saveSettings(input);
        this.cache.setDefaultTtlMs(updated.cacheTtlMinutes * 60 * 1000);
        if (input.dingtalk?.profile !== undefined) {
            this.cache.clear('dingtalk:');
        }
        this.probeCache.clear();
        return updated;
    }
    clearCache(provider) {
        const cleared = this.cache.clear(provider ? `${provider}:` : undefined);
        return { cleared, remaining: this.cache.size() };
    }
    async probeAll(force = false) {
        const settled = await Promise.all(ALL_PROVIDER_IDS.map(async (id) => {
            if (!force && this.probeCache.has(id)) {
                return this.probeCache.get(id);
            }
            const provider = this.providers.get(id);
            if (!provider) {
                return {
                    provider: id,
                    state: 'unconfigured',
                    transport: 'none',
                    message: 'Provider adapter is not registered.',
                    checkedAt: Date.now(),
                };
            }
            try {
                const status = await provider.probe();
                this.probeCache.set(id, status);
                return status;
            }
            catch (error) {
                const err = toError(id, error);
                const fallback = {
                    provider: id,
                    state: err.code === 'unauthenticated'
                        ? 'unauthenticated'
                        : err.code === 'missing_cli'
                            ? 'missing_cli'
                            : err.code === 'rate_limited'
                                ? 'rate_limited'
                                : 'error',
                    transport: 'unknown',
                    message: err.message,
                    actionUrl: err.actionUrl,
                    checkedAt: Date.now(),
                };
                this.probeCache.set(id, fallback);
                return fallback;
            }
        }));
        return {
            providers: settled,
            cacheEntries: this.cache.size(),
            checkedAt: Date.now(),
        };
    }
    resolveTargetProviders(filter) {
        if (filter !== 'all') {
            const p = this.providers.get(filter);
            return p ? [p] : [];
        }
        return ALL_PROVIDER_IDS.map((id) => this.providers.get(id)).filter((p) => p !== undefined);
    }
    async runWithBackoff(fn) {
        let attempt = 0;
        while (true) {
            try {
                return await fn();
            }
            catch (error) {
                if (!isRetryableRateLimit(error) || attempt >= this.retryDelaysMs.length) {
                    throw error;
                }
                const delay = this.retryDelaysMs[attempt++];
                await this.sleep(delay);
            }
        }
    }
    async listChildren(request) {
        const view = request.view ?? 'my_docs';
        const targets = this.resolveTargetProviders(request.provider);
        const items = [];
        const providerErrors = [];
        let nextCursor;
        let stale = false;
        let oldestCachedAt;
        await Promise.all(targets.map(async (provider) => {
            const cacheKey = `${provider.id}:list:${view}:${request.driveId ?? ''}:${request.parentId ?? 'root'}:${request.cursor ?? ''}`;
            if (!request.forceRefresh) {
                const fresh = this.cache.getFresh(cacheKey);
                if (fresh) {
                    items.push(...fresh.value.items);
                    if (request.provider !== 'all')
                        nextCursor = fresh.value.nextCursor;
                    oldestCachedAt = oldestCachedAt ? Math.min(oldestCachedAt, fresh.cachedAt) : fresh.cachedAt;
                    return;
                }
            }
            try {
                const page = await this.runWithBackoff(() => provider.listChildren({
                    parentId: request.parentId ?? null,
                    driveId: request.driveId,
                    view,
                    cursor: request.cursor,
                }));
                const ttlMs = provider.getCacheTtlMs?.() ?? this.cache.getDefaultTtlMs();
                const saved = this.cache.set(cacheKey, page, ttlMs);
                items.push(...page.items);
                if (request.provider !== 'all')
                    nextCursor = page.nextCursor;
                oldestCachedAt = oldestCachedAt ? Math.min(oldestCachedAt, saved.cachedAt) : saved.cachedAt;
            }
            catch (error) {
                const providerError = toError(provider.id, error);
                if (isStaleFallbackEligible(error)) {
                    const cached = this.cache.getStale(cacheKey);
                    if (cached) {
                        items.push(...cached.value.items);
                        if (request.provider !== 'all')
                            nextCursor = cached.value.nextCursor;
                        stale = true;
                        oldestCachedAt = oldestCachedAt ? Math.min(oldestCachedAt, cached.cachedAt) : cached.cachedAt;
                        providerErrors.push(providerError);
                        return;
                    }
                }
                // In `all` mode, ignore silent `unconfigured` errors so connected providers shine cleanly
                if (request.provider === 'all' && providerError.code === 'unconfigured') {
                    return;
                }
                providerErrors.push(providerError);
            }
        }));
        items.sort((a, b) => {
            if (a.kind === 'folder' && b.kind !== 'folder')
                return -1;
            if (a.kind !== 'folder' && b.kind === 'folder')
                return 1;
            return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
        });
        return {
            items,
            nextCursor,
            stale,
            cachedAt: oldestCachedAt,
            providerErrors,
        };
    }
    async search(request) {
        const query = request.query.trim();
        if (!query) {
            return this.listChildren({
                provider: request.provider,
                parentId: null,
                view: request.view,
                forceRefresh: request.forceRefresh,
            });
        }
        const targets = this.resolveTargetProviders(request.provider);
        const items = [];
        const providerErrors = [];
        let stale = false;
        let oldestCachedAt;
        await Promise.all(targets.map(async (provider) => {
            const cacheKey = `${provider.id}:search:${request.view ?? 'all'}:${query.toLowerCase()}`;
            if (!request.forceRefresh) {
                const fresh = this.cache.getFresh(cacheKey);
                if (fresh) {
                    items.push(...fresh.value.items);
                    oldestCachedAt = oldestCachedAt ? Math.min(oldestCachedAt, fresh.cachedAt) : fresh.cachedAt;
                    return;
                }
            }
            try {
                const page = await this.runWithBackoff(() => provider.search({ query, view: request.view }));
                const saved = this.cache.set(cacheKey, page, DEFAULT_SEARCH_CACHE_TTL_MS);
                items.push(...page.items);
                oldestCachedAt = oldestCachedAt ? Math.min(oldestCachedAt, saved.cachedAt) : saved.cachedAt;
            }
            catch (error) {
                const providerError = toError(provider.id, error);
                if (isStaleFallbackEligible(error)) {
                    const cached = this.cache.getStale(cacheKey);
                    if (cached) {
                        items.push(...cached.value.items);
                        stale = true;
                        oldestCachedAt = oldestCachedAt ? Math.min(oldestCachedAt, cached.cachedAt) : cached.cachedAt;
                        providerErrors.push(providerError);
                        return;
                    }
                }
                if (request.provider === 'all' && providerError.code === 'unconfigured') {
                    return;
                }
                providerErrors.push(providerError);
            }
        }));
        items.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        return {
            items,
            stale,
            cachedAt: oldestCachedAt,
            providerErrors,
        };
    }
    async readContent(request) {
        const provider = this.providers.get(request.provider);
        if (!provider) {
            throw new CloudocUpstreamError({
                provider: request.provider,
                code: 'unconfigured',
                message: `Cloudoc provider "${request.provider}" is not registered.`,
            });
        }
        const raw = await this.runWithBackoff(() => provider.readContent({
            provider: request.provider,
            id: request.id,
            url: request.url,
        }));
        const fullText = raw.content ?? '';
        const totalChars = Math.max(raw.totalChars, fullText.length);
        const offset = typeof request.offset === 'number' && Number.isFinite(request.offset) && request.offset > 0
            ? Math.min(Math.floor(request.offset), fullText.length)
            : 0;
        // Do NOT forcibly truncate by default; return full content and let DeepSeek Agent chunk/paginate on demand
        if (typeof request.maxChars !== 'number' || !Number.isFinite(request.maxChars) || request.maxChars <= 0) {
            const content = offset > 0 ? fullText.slice(offset) : fullText;
            return {
                ...raw,
                content,
                truncated: raw.truncated,
                totalChars,
                offset,
                hasMore: false,
            };
        }
        const limit = Math.floor(request.maxChars);
        const content = fullText.slice(offset, offset + limit);
        const nextOffset = offset + content.length;
        const hasMore = nextOffset < fullText.length;
        return {
            ...raw,
            content,
            truncated: raw.truncated || hasMore,
            totalChars,
            offset,
            ...(hasMore ? { nextOffset } : {}),
            hasMore,
        };
    }
    async runSetupAction(request) {
        const provider = this.providers.get(request.provider);
        if (!provider) {
            return {
                provider: request.provider,
                action: request.action,
                ok: false,
                message: `Provider "${request.provider}" is not registered.`,
            };
        }
        if (request.action === 'open_auth_page') {
            const target = OFFICIAL_AUTH_URLS[request.provider];
            if (!target) {
                return {
                    provider: request.provider,
                    action: request.action,
                    ok: false,
                    message: request.provider === 'wps'
                        ? 'WPS 个人版无需手动打开控制台，请直接调用 login_cli（kdocs-cli 会自动弹出系统浏览器完成扫码授权）。'
                        : request.provider === 'dingtalk'
                            ? '钉钉文档无需手动建应用或打开网页控制台，请直接调用 login_cli（dws 会自动弹出系统浏览器让您选择已有企业身份完成 OAuth 授权）。'
                            : '该平台没有单独的网页授权页。',
                };
            }
            const opened = await this.openExternalUrl(target.url);
            return {
                provider: request.provider,
                action: request.action,
                ok: opened.ok,
                message: opened.ok
                    ? `已在你的系统默认浏览器前台弹出「${target.label}」（${target.url}），请直接在该浏览器窗口中扫码登录。`
                    : `未能自动拉起系统浏览器（${opened.message ?? '未知原因'}），请点击链接手动打开：${target.url}`,
            };
        }
        if (request.action === 'install_cli') {
            if (!provider.installCli) {
                return {
                    provider: request.provider,
                    action: request.action,
                    ok: false,
                    message: '该平台采用云端托管 MCP，无需安装本地 CLI。',
                };
            }
            const res = await provider.installCli();
            this.probeCache.delete(request.provider);
            const status = await provider.probe();
            this.probeCache.set(request.provider, status);
            if (res.ok) {
                await this.updateService.checkAll(true).catch(() => { });
            }
            return {
                provider: request.provider,
                action: request.action,
                ok: res.ok && status.state !== 'missing_cli',
                message: res.message,
                status,
            };
        }
        if (request.action === 'login_cli') {
            if (!provider.loginCli) {
                return {
                    provider: request.provider,
                    action: request.action,
                    ok: false,
                    message: '该平台采用个人 Token 授权，无需 CLI 登录。',
                };
            }
            const res = await provider.loginCli();
            this.probeCache.delete(request.provider);
            const status = await provider.probe();
            this.probeCache.set(request.provider, status);
            return {
                provider: request.provider,
                action: request.action,
                ok: res.ok && status.state === 'connected',
                message: res.message,
                status,
            };
        }
        if (request.action === 'clear_config') {
            let logoutMessage = '';
            if (provider.logoutCli) {
                try {
                    const logoutRes = await provider.logoutCli();
                    if (logoutRes.message)
                        logoutMessage = logoutRes.message;
                }
                catch {
                    // Best-effort CLI logout; continue clearing local config & cache
                }
            }
            if (request.provider === 'qqdocs') {
                this.configStore.saveSettings({ qqdocs: { token: '' } });
            }
            else if (request.provider === 'feishu') {
                this.configStore.saveSettings({ feishu: { appId: '', appSecret: '' } });
            }
            else if (request.provider === 'dingtalk') {
                this.configStore.saveSettings({ dingtalk: { profile: '' } });
            }
            else {
                this.configStore.clearLastUpdateReport();
            }
            this.cache.clear(`${request.provider}:`);
            this.probeCache.delete(request.provider);
            const status = await provider.probe();
            this.probeCache.set(request.provider, status);
            const defaultMsg = request.provider === 'qqdocs'
                ? '已清除腾讯文档个人 Token 配置，可以重新配置。'
                : request.provider === 'wps'
                    ? logoutMessage || '已退出 WPS 个人账号登录态，可以重新配置。'
                    : request.provider === 'dingtalk'
                        ? logoutMessage || '已退出钉钉企业账号登录态并清除当前 Profile 配置，可以重新登录。'
                        : '已清除飞书个人 App 凭证与登录态，可以重新配置。';
            return {
                provider: request.provider,
                action: request.action,
                ok: status.state !== 'connected',
                message: defaultMsg,
                status,
            };
        }
        if (request.action === 'logout_cli') {
            if (!provider.logoutCli) {
                return {
                    provider: request.provider,
                    action: request.action,
                    ok: false,
                    message: '该平台不支持 CLI 退出登录，请直接清空 Token 配置。',
                };
            }
            const res = await provider.logoutCli();
            this.probeCache.delete(request.provider);
            this.cache.clear(`${request.provider}:`);
            const status = await provider.probe();
            this.probeCache.set(request.provider, status);
            return {
                provider: request.provider,
                action: request.action,
                ok: res.ok,
                message: res.message,
                status,
            };
        }
        if (request.action === 'upgrade_cli') {
            if (!provider.upgradeCli) {
                return {
                    provider: request.provider,
                    action: request.action,
                    ok: false,
                    message: '该平台暂不支持自动升级，请使用「测试试拉目录」刷新状态。',
                };
            }
            const prevStatus = this.probeCache.get(request.provider);
            const wasConnected = prevStatus?.state === 'connected';
            const res = await provider.upgradeCli();
            this.probeCache.delete(request.provider);
            const status = await provider.probe();
            this.probeCache.set(request.provider, status);
            if (res.ok) {
                await this.updateService.checkAll(true).catch(() => { });
            }
            const authLost = res.ok && wasConnected && status.state !== 'connected';
            const finalMessage = authLost
                ? `${res.message}（警告：升级后探测状态变为 ${status.state}，原因：${status.message ?? '未知'}）`
                : res.ok && status.state === 'connected' && !res.message.includes('授权')
                    ? `${res.message}（原有授权保持有效）`
                    : res.message;
            return {
                provider: request.provider,
                action: request.action,
                ok: res.ok && !authLost,
                message: finalMessage,
                status,
            };
        }
        // `test_connection`: force probe + live root directory sample fetch
        this.probeCache.delete(request.provider);
        const status = await provider.probe();
        this.probeCache.set(request.provider, status);
        if (status.state !== 'connected') {
            return {
                provider: request.provider,
                action: 'test_connection',
                ok: false,
                message: status.message || `连接状态：${status.state}`,
                status,
            };
        }
        try {
            const listRes = await this.listChildren({
                provider: request.provider,
                parentId: null,
                view: 'my_docs',
                forceRefresh: true,
            });
            const sampleTitles = listRes.items.slice(0, 3).map((n) => n.title);
            return {
                provider: request.provider,
                action: 'test_connection',
                ok: true,
                message: listRes.items.length > 0
                    ? `连接成功，根目录读取到 ${listRes.items.length} 项（如：${sampleTitles.join('、')}）`
                    : '连接成功，当前个人根目录暂无文件。',
                status,
                sampleTitles,
                sampleCount: listRes.items.length,
            };
        }
        catch (error) {
            return {
                provider: request.provider,
                action: 'test_connection',
                ok: false,
                message: error instanceof Error ? error.message : String(error),
                status,
            };
        }
    }
}
//# sourceMappingURL=service.js.map