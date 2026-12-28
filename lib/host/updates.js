import { McpHttpClient } from './mcp-client.js';
import { execFileSafe } from './provider.js';
export const LARK_CLI_NPM_LATEST_URL = 'https://registry.npmjs.org/@larksuite/cli/latest';
export const LARK_MCP_NPM_LATEST_URL = 'https://registry.npmjs.org/@larksuiteoapi/lark-mcp/latest';
export const DWS_CLI_NPM_LATEST_URL = 'https://registry.npmjs.org/dingtalk-workspace-cli/latest';
/**
 * Extract the first semantic version (`X.Y.Z`) from arbitrary CLI stdout.
 */
export function extractSemver(text) {
    const match = /\bv?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/.exec(text);
    return match ? match[1] : undefined;
}
/**
 * Compare two semver strings. Returns >0 if `a > b`, <0 if `a < b`, 0 if equal.
 */
export function compareSemver(a, b) {
    const parse = (v) => v
        .replace(/^v/i, '')
        .split('-')[0]
        .split('.')
        .map((n) => Number.parseInt(n, 10) || 0);
    const pa = parse(a);
    const pb = parse(b);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i += 1) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0)
            return diff;
    }
    return 0;
}
function extractServerVersion(initRes) {
    const info = initRes.serverInfo;
    if (typeof info?.version === 'string' && info.version.trim().length > 0)
        return info.version.trim();
    if (typeof initRes.protocolVersion === 'string')
        return `MCP ${initRes.protocolVersion}`;
    return undefined;
}
export class CloudocUpdateService {
    configStore;
    execFile;
    fetchImpl;
    now;
    constructor(options) {
        this.configStore = options.configStore;
        this.execFile = options.execFile ?? execFileSafe;
        this.fetchImpl = options.fetchImpl ?? fetch;
        this.now = options.now ?? (() => Date.now());
    }
    async checkMcpSchemaUpdate(params) {
        const checkedAt = this.now();
        try {
            const client = new McpHttpClient({
                provider: params.provider,
                endpoint: params.endpoint,
                authorizationHeader: params.authorizationHeader,
                timeoutMs: 10_000,
                fetchImpl: this.fetchImpl,
            });
            const initRes = await client.initialize().catch(() => ({}));
            const tools = await client.listTools();
            const toolNames = tools.map((t) => t.name).sort();
            const serverVersion = extractServerVersion(initRes);
            const prev = this.configStore.getMcpSnapshot(params.snapshotKey);
            const addedTools = prev ? toolNames.filter((name) => !prev.toolNames.includes(name)) : [];
            const removedTools = prev ? prev.toolNames.filter((name) => !toolNames.includes(name)) : [];
            const versionChanged = Boolean(prev?.serverVersion && serverVersion && prev.serverVersion !== serverVersion);
            const schemaChanged = Boolean(prev && (addedTools.length > 0 || removedTools.length > 0 || versionChanged));
            this.configStore.saveMcpSnapshot(params.snapshotKey, {
                serverVersion,
                toolNames,
                updatedAt: checkedAt,
            });
            const currentLabel = serverVersion ? `${serverVersion} (${toolNames.length} tools)` : `${toolNames.length} tools`;
            if (schemaChanged) {
                const parts = [];
                if (versionChanged)
                    parts.push(`版本 ${prev?.serverVersion} → ${serverVersion}`);
                if (addedTools.length > 0)
                    parts.push(`新增工具: ${addedTools.slice(0, 3).join(', ')}`);
                if (removedTools.length > 0)
                    parts.push(`变更/移除 ${removedTools.length} 个工具`);
                return {
                    provider: params.provider,
                    target: params.target,
                    currentVersion: prev?.serverVersion ?? currentLabel,
                    latestVersion: serverVersion ?? currentLabel,
                    hasUpdate: true,
                    schemaChanged: true,
                    addedTools,
                    canAutoUpgrade: false,
                    status: 'schema_changed',
                    message: `检测到云端 MCP 能力更新（${parts.join('；')}），已自动同步工具清单。`,
                    checkedAt,
                };
            }
            return {
                provider: params.provider,
                target: params.target,
                currentVersion: currentLabel,
                latestVersion: currentLabel,
                hasUpdate: false,
                schemaChanged: false,
                canAutoUpgrade: false,
                status: 'up_to_date',
                message: `云端 MCP 已是最新（${toolNames.length} 个可用工具）`,
                checkedAt,
            };
        }
        catch (error) {
            return {
                provider: params.provider,
                target: params.target,
                hasUpdate: false,
                canAutoUpgrade: false,
                status: 'check_failed',
                message: error instanceof Error ? error.message : String(error),
                checkedAt,
            };
        }
    }
    async checkQqdocs() {
        const cfg = this.configStore.getEffectiveConfig().qqdocs;
        const checkedAt = this.now();
        if (!cfg.token) {
            return {
                provider: 'qqdocs',
                target: 'qqdocs-mcp',
                hasUpdate: false,
                canAutoUpgrade: false,
                status: 'unconfigured',
                message: '配置个人 Token 后可自动监测腾讯文档云端 MCP 工具更新',
                checkedAt,
            };
        }
        return this.checkMcpSchemaUpdate({
            provider: 'qqdocs',
            snapshotKey: 'qqdocs-mcp',
            target: 'qqdocs-mcp',
            endpoint: cfg.endpoint,
            authorizationHeader: cfg.token,
        });
    }
    async checkWps() {
        const cfg = this.configStore.getEffectiveConfig().wps;
        const checkedAt = this.now();
        const cliPath = cfg.cliPath || 'kdocs-cli';
        try {
            const verRes = await this.execFile(cliPath, ['version'], { timeoutMs: 8_000 });
            if (verRes.exitCode !== 0) {
                return {
                    provider: 'wps',
                    target: 'kdocs-cli',
                    hasUpdate: false,
                    canAutoUpgrade: true,
                    upgradeCommand: 'kdocs-cli upgrade --yes',
                    status: 'check_failed',
                    message: (verRes.stderr || verRes.stdout || '无法执行 kdocs-cli').trim(),
                    checkedAt,
                };
            }
            const currentVersion = extractSemver(verRes.stdout) ?? (verRes.stdout.trim() || undefined);
            const checkRes = await this.execFile(cliPath, ['upgrade', '--check'], { timeoutMs: 12_000 });
            const combined = `${checkRes.stdout}\n${checkRes.stderr}`.trim();
            let latestVersion;
            let explicitHasUpdate;
            try {
                const parsed = JSON.parse(checkRes.stdout.trim());
                latestVersion = parsed.latest_version ?? parsed.latest;
                explicitHasUpdate = parsed.has_update ?? parsed.update_available;
            }
            catch {
                const versions = Array.from(combined.matchAll(/\bv?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/g)).map((m) => m[1]);
                if (versions.length > 0) {
                    latestVersion = versions[versions.length - 1];
                }
            }
            const semverNewer = Boolean(currentVersion && latestVersion) && compareSemver(latestVersion, currentVersion) > 0;
            const hasUpdate = explicitHasUpdate === true || semverNewer;
            if (hasUpdate) {
                return {
                    provider: 'wps',
                    target: 'kdocs-cli',
                    currentVersion,
                    latestVersion,
                    hasUpdate: true,
                    canAutoUpgrade: true,
                    upgradeCommand: 'kdocs-cli upgrade --yes',
                    status: 'update_available',
                    message: `发现 kdocs-cli 新版本 ${latestVersion ?? ''}（当前 ${currentVersion ?? 'unknown'}）`.trim(),
                    checkedAt,
                };
            }
            return {
                provider: 'wps',
                target: 'kdocs-cli',
                currentVersion,
                latestVersion: latestVersion ?? currentVersion,
                hasUpdate: false,
                canAutoUpgrade: true,
                upgradeCommand: 'kdocs-cli upgrade --yes',
                status: 'up_to_date',
                message: currentVersion ? `kdocs-cli v${currentVersion} 已是最新` : 'kdocs-cli 已是最新',
                checkedAt,
            };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    provider: 'wps',
                    target: 'kdocs-cli',
                    hasUpdate: false,
                    canAutoUpgrade: false,
                    upgradeCommand: 'curl -fsSL https://raw.githubusercontent.com/kdocs-app/kdocs-skill/master/scripts/setup.sh -o /tmp/setup.sh && bash /tmp/setup.sh',
                    status: 'not_installed',
                    message: '尚未安装 kdocs-cli',
                    checkedAt,
                };
            }
            return {
                provider: 'wps',
                target: 'kdocs-cli',
                hasUpdate: false,
                canAutoUpgrade: true,
                upgradeCommand: 'kdocs-cli upgrade',
                status: 'check_failed',
                message: error instanceof Error ? error.message : String(error),
                checkedAt,
            };
        }
    }
    async fetchNpmLatest(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8_000);
        try {
            const res = await this.fetchImpl(url, {
                headers: { Accept: 'application/json' },
                signal: controller.signal,
            });
            if (!res.ok)
                return undefined;
            const json = (await res.json());
            return typeof json.version === 'string' ? json.version.trim() : undefined;
        }
        catch {
            return undefined;
        }
        finally {
            clearTimeout(timer);
        }
    }
    async checkFeishu() {
        const cfg = this.configStore.getEffectiveConfig().feishu;
        const checkedAt = this.now();
        const isMcp = cfg.transport === 'mcp';
        const target = isMcp ? '@larksuiteoapi/lark-mcp' : 'lark-cli';
        const registryUrl = isMcp ? LARK_MCP_NPM_LATEST_URL : LARK_CLI_NPM_LATEST_URL;
        const upgradeCommand = isMcp
            ? 'npx -y @larksuiteoapi/lark-mcp@latest --version'
            : 'lark-cli update';
        const latestPromise = this.fetchNpmLatest(registryUrl);
        let currentVersion;
        let notInstalled = false;
        try {
            const res = await this.execFile(cfg.cliPath || 'lark-cli', ['--version'], { timeoutMs: 8_000 });
            currentVersion = extractSemver(`${res.stdout}\n${res.stderr}`);
            if (!currentVersion) {
                const res2 = await this.execFile(cfg.cliPath || 'lark-cli', ['version'], { timeoutMs: 8_000 });
                currentVersion = extractSemver(`${res2.stdout}\n${res2.stderr}`);
            }
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT')
                notInstalled = true;
        }
        const latestVersion = await latestPromise;
        if (notInstalled) {
            return {
                provider: 'feishu',
                target,
                latestVersion,
                hasUpdate: false,
                canAutoUpgrade: true,
                upgradeCommand,
                status: 'not_installed',
                message: latestVersion ? `尚未安装 ${target}（官方最新 v${latestVersion}）` : `尚未安装 ${target}`,
                checkedAt,
            };
        }
        if (currentVersion && latestVersion && compareSemver(latestVersion, currentVersion) > 0) {
            return {
                provider: 'feishu',
                target,
                currentVersion,
                latestVersion,
                hasUpdate: true,
                canAutoUpgrade: true,
                upgradeCommand,
                status: 'update_available',
                message: `发现 ${target} 新版本 v${latestVersion}（当前 v${currentVersion}）`,
                checkedAt,
            };
        }
        return {
            provider: 'feishu',
            target,
            currentVersion,
            latestVersion: latestVersion ?? currentVersion,
            hasUpdate: false,
            canAutoUpgrade: true,
            upgradeCommand,
            status: currentVersion ? 'up_to_date' : 'check_failed',
            message: currentVersion ? `${target} v${currentVersion} 已是最新` : `无法读取 ${target} 当前版本`,
            checkedAt,
        };
    }
    async checkDingtalk() {
        const cfg = this.configStore.getEffectiveConfig().dingtalk;
        const checkedAt = this.now();
        const cliPath = cfg.cliPath || 'dws';
        const upgradeCommand = 'dws upgrade -y';
        const latestFromNpmPromise = this.fetchNpmLatest(DWS_CLI_NPM_LATEST_URL);
        let currentVersion;
        let notInstalled = false;
        let checkLatest;
        let explicitHasUpdate;
        try {
            const verRes = await this.execFile(cliPath, ['--version'], { timeoutMs: 8_000 });
            const verLines = `${verRes.stdout}\n${verRes.stderr}`;
            currentVersion = extractSemver(verLines);
            const checkRes = await this.execFile(cliPath, ['upgrade', '--check'], { timeoutMs: 12_000 }).catch(() => null);
            if (checkRes) {
                const combined = `${checkRes.stdout}\n${checkRes.stderr}`.trim();
                try {
                    const parsed = JSON.parse(checkRes.stdout.trim());
                    checkLatest = parsed.latest_version ?? parsed.latestVersion ?? parsed.latest;
                    explicitHasUpdate = parsed.has_update ?? parsed.hasUpdate ?? parsed.update_available;
                }
                catch {
                    const versions = Array.from(combined.matchAll(/\bv?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/g)).map((m) => m[1]);
                    if (versions.length > 0) {
                        checkLatest = versions[versions.length - 1];
                    }
                }
            }
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT')
                notInstalled = true;
        }
        const npmLatest = await latestFromNpmPromise;
        const latestVersion = checkLatest && npmLatest
            ? compareSemver(npmLatest, checkLatest) > 0
                ? npmLatest
                : checkLatest
            : npmLatest ?? checkLatest;
        if (notInstalled) {
            return {
                provider: 'dingtalk',
                target: 'dws',
                latestVersion,
                hasUpdate: false,
                canAutoUpgrade: true,
                upgradeCommand: 'npm install -g dingtalk-workspace-cli@latest',
                status: 'not_installed',
                message: latestVersion ? `尚未安装 dws CLI（官方最新 v${latestVersion}）` : '尚未安装 dws CLI',
                checkedAt,
            };
        }
        const semverNewer = Boolean(currentVersion && latestVersion) && compareSemver(latestVersion, currentVersion) > 0;
        const hasUpdate = explicitHasUpdate === true || semverNewer;
        if (hasUpdate) {
            return {
                provider: 'dingtalk',
                target: 'dws',
                currentVersion,
                latestVersion,
                hasUpdate: true,
                canAutoUpgrade: true,
                upgradeCommand,
                status: 'update_available',
                message: `发现 dws CLI 新版本 v${latestVersion ?? ''}（当前 v${currentVersion ?? 'unknown'}）`.trim(),
                checkedAt,
            };
        }
        return {
            provider: 'dingtalk',
            target: 'dws',
            currentVersion,
            latestVersion: latestVersion ?? currentVersion,
            hasUpdate: false,
            canAutoUpgrade: true,
            upgradeCommand,
            status: currentVersion ? 'up_to_date' : 'check_failed',
            message: currentVersion ? `dws CLI v${currentVersion} 已是最新` : '无法读取 dws CLI 当前版本',
            checkedAt,
        };
    }
    async checkAll(force = false) {
        const cfg = this.configStore.getEffectiveConfig();
        const intervalMs = cfg.updateCheckIntervalHours * 3600 * 1000;
        const cached = this.configStore.getLastUpdateReport();
        if (!force && cached && cached.updates.length >= 4 && this.now() - cached.checkedAt < intervalMs) {
            return { ...cached, fromCache: true };
        }
        const updates = await Promise.all([
            this.checkQqdocs(),
            this.checkWps(),
            this.checkFeishu(),
            this.checkDingtalk(),
        ]);
        const report = {
            updates,
            checkedAt: this.now(),
            fromCache: false,
        };
        this.configStore.saveLastUpdateReport(report);
        return report;
    }
}
//# sourceMappingURL=updates.js.map