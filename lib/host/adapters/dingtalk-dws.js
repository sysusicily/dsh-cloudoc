import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { DEFAULT_MAX_CONTENT_CHARS, } from '../../shared/protocol.js';
import { escapeMdCell, extractOoxmlText, renderMarkdownTable } from '../ooxml.js';
import { CloudocUpstreamError, execFileSafe, resolveCliBinary, } from '../provider.js';
export { extractOoxmlText };
export const DWS_INSTALL_COMMAND = 'npm install -g dingtalk-workspace-cli@latest';
export const DINGTALK_ADMIN_CONSOLE_URL = 'https://open-dev.dingtalk.com/';
export const MAX_DINGTALK_DOWNLOAD_BYTES = 20 * 1024 * 1024;
const MAX_SHEETS_TO_READ = 5;
const MAX_AITABLE_TABLES_TO_READ = 5;
const DEFAULT_SHEET_RANGE = 'A1:Z100';
const DINGTALK_ADMIN_BLOCKED_HINT = '当前企业组织尚未开启 CLI 访问权限，或你的账号不在 CLI 授权白名单中。请联系当前企业管理员前往「钉钉开发者后台（open-dev.dingtalk.com）→ 更多 → 基本信息 → CLI 访问管理」开启授权，或在设置页切换至其他已授权企业 Profile。';
const DINGTALK_NO_ENTERPRISE_HINT = '当前钉钉账号未加入任何企业组织。本插件仅支持已加入钉钉企业的用户以企业身份授权读取文档，请切换已加入企业的钉钉账号重新登录。';
const PURE_BINARY_EXTENSIONS = new Set([
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'bmp',
    'ico',
    'svgz',
    'tif',
    'tiff',
    'heic',
    'mp4',
    'mov',
    'avi',
    'mkv',
    'wmv',
    'flv',
    'webm',
    'mp3',
    'wav',
    'flac',
    'aac',
    'm4a',
    'ogg',
    'zip',
    'tar',
    'gz',
    'tgz',
    'bz2',
    'xz',
    'rar',
    '7z',
    'exe',
    'dmg',
    'pkg',
    'msi',
    'apk',
    'ipa',
    'bin',
    'so',
    'dll',
    'dylib',
    'wasm',
    'psd',
    'ai',
    'sketch',
    'fig',
    'doc',
    'xls',
    'ppt',
]);
const TEXT_LIKE_EXTENSIONS = new Set([
    'md',
    'markdown',
    'txt',
    'csv',
    'tsv',
    'json',
    'jsonl',
    'yaml',
    'yml',
    'xml',
    'html',
    'htm',
    'css',
    'scss',
    'less',
    'js',
    'mjs',
    'cjs',
    'jsx',
    'ts',
    'tsx',
    'py',
    'rb',
    'go',
    'rs',
    'java',
    'kt',
    'swift',
    'c',
    'h',
    'cpp',
    'hpp',
    'cs',
    'php',
    'sh',
    'bash',
    'zsh',
    'sql',
    'toml',
    'ini',
    'cfg',
    'conf',
    'env',
    'log',
    'rtf',
    'svg',
]);
function parseCliJson(raw) {
    const trimmed = raw.trim();
    if (!trimmed)
        return {};
    try {
        return JSON.parse(trimmed);
    }
    catch {
        const lines = trimmed.split(/\r?\n/).reverse();
        for (const line of lines) {
            const candidate = line.trim();
            if (!candidate.startsWith('{') && !candidate.startsWith('['))
                continue;
            try {
                return JSON.parse(candidate);
            }
            catch {
                // continue searching lines
            }
        }
        return trimmed;
    }
}
export function formatDwsError(rawText) {
    const parsed = parseCliJson(rawText);
    let baseMessage = rawText.trim();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed;
        const errObj = obj.error && typeof obj.error === 'object'
            ? obj.error
            : obj;
        const extracted = errObj.message ?? errObj.msg ?? errObj.errmsg ?? obj.message ?? obj.msg;
        if (typeof extracted === 'string' && extracted.trim().length > 0) {
            baseMessage = extracted.trim();
        }
    }
    const combined = `${baseMessage} ${rawText}`.toLowerCase();
    const isAdminBlocked = combined.includes('cli 授权人员') ||
        combined.includes('cli授权人员') ||
        combined.includes('cli 访问管理') ||
        combined.includes('cli访问管理') ||
        combined.includes('尚未开启 cli') ||
        combined.includes('未开启 cli') ||
        combined.includes('未开启cli') ||
        combined.includes('不在该组织的') ||
        combined.includes('cli_not_enabled') ||
        combined.includes('cli_access_denied') ||
        combined.includes('cli whitelist') ||
        combined.includes('请联系组织管理员') ||
        combined.includes('组织管理员开启');
    if (isAdminBlocked) {
        return {
            message: DINGTALK_ADMIN_BLOCKED_HINT,
            isAdminBlocked: true,
            isNoEnterprise: false,
            isAuthError: true,
            isRateLimited: false,
        };
    }
    const isNoEnterprise = combined.includes('未加入任何企业') ||
        combined.includes('未加入任何组织') ||
        combined.includes('没有归属企业') ||
        combined.includes('没有企业') ||
        combined.includes('no organization') ||
        combined.includes('no enterprise') ||
        combined.includes('no corp') ||
        combined.includes('org_not_found');
    if (isNoEnterprise) {
        return {
            message: DINGTALK_NO_ENTERPRISE_HINT,
            isAdminBlocked: false,
            isNoEnterprise: true,
            isAuthError: true,
            isRateLimited: false,
        };
    }
    const isRateLimited = combined.includes('429') ||
        combined.includes('rate limit') ||
        combined.includes('ratelimit') ||
        combined.includes('qps') ||
        combined.includes('frequency') ||
        combined.includes('too many requests');
    const isAuthError = combined.includes('401') ||
        combined.includes('unauth') ||
        combined.includes('not_logged_in') ||
        combined.includes('not logged in') ||
        combined.includes('未登录') ||
        combined.includes('请先登录') ||
        combined.includes('token expired') ||
        combined.includes('invalid token') ||
        combined.includes('dws auth login');
    return {
        message: baseMessage || 'dws CLI 执行异常',
        isAdminBlocked: false,
        isNoEnterprise: false,
        isAuthError,
        isRateLimited,
    };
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
function cleanExt(rawExt, title) {
    if (typeof rawExt === 'string' && rawExt.trim().length > 0) {
        return rawExt.trim().replace(/^\./, '').toLowerCase();
    }
    const fromTitle = extname(title).replace(/^\./, '').toLowerCase();
    return fromTitle;
}
export function mapDingtalkKind(rawType, title, rawExt) {
    const s = String(rawType ?? '').trim().toLowerCase();
    const ext = cleanExt(rawExt, title);
    if (s === 'folder' ||
        s === 'dir' ||
        s === 'directory' ||
        s === 'orgspace' ||
        s === 'myspace' ||
        s === 'space') {
        return 'folder';
    }
    if (s === 'wiki' || s === 'workspace' || s === 'mywikispace' || s === 'orgwikispace') {
        return 'wiki';
    }
    if (s === 'axls' ||
        s === 'asheet' ||
        s === 'sheet' ||
        s === 'spreadsheet' ||
        s === 'able' ||
        s === 'aitable' ||
        s === 'notable' ||
        s === 'base' ||
        s === 'bitable' ||
        ext === 'axls' ||
        ext === 'able' ||
        ext === 'xlsx' ||
        ext === 'xls' ||
        ext === 'csv') {
        return 'sheet';
    }
    if (s === 'slide' ||
        s === 'presentation' ||
        s === 'ppt' ||
        s === 'pptx' ||
        ext === 'ppt' ||
        ext === 'pptx') {
        return 'slide';
    }
    if (s === 'adoc' ||
        s === 'alidoc' ||
        s === 'doc' ||
        s === 'document' ||
        s === 'amind' ||
        s === 'mind' ||
        s === 'mindmap' ||
        s === 'adraw' ||
        s === 'whiteboard' ||
        s === 'board' ||
        ext === 'adoc' ||
        ext === 'amind' ||
        ext === 'adraw' ||
        ext === 'docx' ||
        ext === 'pdf' ||
        TEXT_LIKE_EXTENSIONS.has(ext)) {
        return 'doc';
    }
    return 'other';
}
function extractRows(payload) {
    if (Array.isArray(payload)) {
        return { rows: payload.filter((x) => !!x && typeof x === 'object') };
    }
    if (!payload || typeof payload !== 'object')
        return { rows: [] };
    const obj = payload;
    const data = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
        ? obj.data
        : obj;
    const list = data.items ??
        data.entries ??
        data.files ??
        data.nodes ??
        data.spaces ??
        data.workspaces ??
        data.profiles ??
        data.results ??
        data.list ??
        data.records ??
        obj.items ??
        obj.entries ??
        obj.files ??
        obj.nodes ??
        obj.spaces ??
        obj.workspaces ??
        obj.profiles ??
        obj.list ??
        [];
    const rows = Array.isArray(list)
        ? list.filter((x) => !!x && typeof x === 'object')
        : [];
    const cursorRaw = data.nextCursor ??
        data.next_cursor ??
        data.nextToken ??
        data.next_token ??
        data.nextPageToken ??
        data.next_page_token ??
        data.pageToken ??
        data.page_token ??
        obj.nextCursor ??
        obj.next_cursor;
    const nextCursor = typeof cursorRaw === 'string' && cursorRaw.trim().length > 0 ? cursorRaw.trim() : undefined;
    return { rows, nextCursor };
}
function pickString(obj, keys) {
    for (const k of keys) {
        const val = obj[k];
        if (typeof val === 'string' && val.trim().length > 0)
            return val.trim();
        if (typeof val === 'number' && Number.isFinite(val))
            return String(val);
    }
    return undefined;
}
export function parseDwsProfiles(payload) {
    const { rows } = extractRows(payload);
    const out = [];
    const seen = new Set();
    for (const row of rows) {
        const corpId = pickString(row, ['corpId', 'corp_id', 'orgId', 'org_id']);
        const corpName = pickString(row, ['corpName', 'corp_name', 'orgName', 'org_name']);
        const userId = pickString(row, ['userId', 'user_id', 'uid']);
        const userName = pickString(row, ['userName', 'user_name', 'nick', 'name']);
        const explicitId = pickString(row, ['profile', 'id', 'key']);
        const id = explicitId ??
            (corpId && userId ? `${corpId}:${userId}` : corpId ?? userId ?? '');
        if (!id || seen.has(id))
            continue;
        seen.add(id);
        const isCurrent = Boolean(row.current ?? row.isCurrent ?? row.is_current ?? row.active ?? row.isDefault);
        const labelParts = [userName, corpName ?? corpId].filter((p) => Boolean(p));
        out.push({
            id,
            label: labelParts.length > 0 ? labelParts.join(' · ') : id,
            corpId,
            corpName,
            userId,
            userName,
            isCurrent,
        });
    }
    return out;
}
function normalizeDingtalkNode(row, options) {
    const id = pickString(row, [
        'dentryUuid',
        'dentry_uuid',
        'nodeId',
        'node_id',
        'workspaceId',
        'workspace_id',
        'spaceId',
        'space_id',
        'fileId',
        'file_id',
        'docKey',
        'baseId',
        'base_id',
        'uuid',
        'id',
    ]);
    if (!id)
        return null;
    const title = pickString(row, ['name', 'title', 'fileName', 'file_name', 'spaceName', 'workspaceName']) ?? id;
    const rawType = row.dentryType ??
        row.nodeType ??
        row.docType ??
        row.fileType ??
        row.type ??
        row.category ??
        row.spaceType;
    const rawExt = row.extension ?? row.ext ?? row.fileExtension ?? row.suffix;
    const kind = options.forcedKind ?? mapDingtalkKind(rawType, title, rawExt);
    const parentId = pickString(row, ['parentId', 'parent_id', 'parentDentryUuid', 'parentNodeId']) ??
        options.fallbackParentId;
    const url = pickString(row, ['url', 'webUrl', 'web_url', 'docUrl', 'link', 'shareUrl']);
    const rawPath = pickString(row, ['path', 'pathLabel', 'workspaceName', 'spaceName', 'source']);
    const pathLabel = options.pathPrefix
        ? rawPath && rawPath !== options.pathPrefix
            ? `${options.pathPrefix} / ${rawPath}`
            : options.pathPrefix
        : rawPath;
    const driveId = options.forcedDriveId ??
        (pickString(row, ['workspaceId', 'workspace_id'])
            ? `wiki:${pickString(row, ['workspaceId', 'workspace_id'])}`
            : pickString(row, ['spaceId', 'space_id'])
                ? `space:${pickString(row, ['spaceId', 'space_id'])}`
                : undefined);
    return {
        provider: 'dingtalk',
        id,
        parentId,
        driveId,
        kind,
        title,
        url,
        updatedAt: parseTimestamp(row.modifiedTime ??
            row.modifyTime ??
            row.modified_time ??
            row.updatedAt ??
            row.updated_at ??
            row.lastEditTime ??
            row.createTime ??
            row.createdAt),
        pathLabel,
    };
}
function classifyDingtalkContent(params) {
    const t = (params.rawType ?? '').toLowerCase();
    const ext = (params.ext ?? '').replace(/^\./, '').toLowerCase();
    const url = (params.url ?? '').toLowerCase();
    if (ext === 'able' ||
        t === 'able' ||
        t === 'aitable' ||
        t === 'notable' ||
        t === 'base' ||
        t === 'bitable' ||
        url.includes('/notable/') ||
        url.includes('/base/')) {
        return 'able';
    }
    if (ext === 'axls' || t === 'axls' || t === 'asheet' || t === 'sheet' || t === 'spreadsheet') {
        return 'axls';
    }
    if (ext === 'amind' || t === 'amind' || t === 'mind' || t === 'mindmap') {
        return 'amind';
    }
    if (ext === 'adraw' || t === 'adraw' || t === 'whiteboard' || t === 'board') {
        return 'adraw';
    }
    if (ext === 'adoc' ||
        t === 'adoc' ||
        t === 'alidoc' ||
        t === 'doc' ||
        t === 'document' ||
        t === 'wiki_doc') {
        return 'adoc';
    }
    if (ext.length > 0 && ext !== 'adoc') {
        return 'stored';
    }
    if (t === 'file' || t === 'normal' || t === 'attachment') {
        return 'stored';
    }
    return 'adoc';
}
function formatMindNodesToMarkdown(rows) {
    if (rows.length === 0)
        return '';
    const entries = [];
    const byId = new Map();
    for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const id = pickString(row, ['id', 'nodeId', 'topicId']) ?? `node-${i}`;
        const parentId = pickString(row, ['parentId', 'parent_id', 'parentNodeId']);
        const text = pickString(row, ['text', 'title', 'content', 'label', 'name']) ??
            (typeof row.data === 'object' && row.data !== null
                ? pickString(row.data, ['text', 'title'])
                : undefined) ??
            id;
        const entry = { id, parentId, text };
        entries.push(entry);
        byId.set(id, entry);
    }
    const childrenMap = new Map();
    const roots = [];
    for (const entry of entries) {
        if (entry.parentId && byId.has(entry.parentId) && entry.parentId !== entry.id) {
            const list = childrenMap.get(entry.parentId) ?? [];
            list.push(entry);
            childrenMap.set(entry.parentId, list);
        }
        else {
            roots.push(entry);
        }
    }
    const lines = [];
    const visited = new Set();
    const walk = (node, depth) => {
        if (visited.has(node.id))
            return;
        visited.add(node.id);
        const indent = '  '.repeat(Math.min(depth, 8));
        lines.push(`${indent}- ${node.text}`);
        for (const child of childrenMap.get(node.id) ?? []) {
            walk(child, depth + 1);
        }
    };
    for (const root of roots) {
        walk(root, 0);
    }
    for (const entry of entries) {
        if (!visited.has(entry.id)) {
            walk(entry, 0);
        }
    }
    return lines.join('\n');
}
function collectWhiteboardTexts(value, out, seen, depth = 0) {
    if (depth > 12 || value === null || value === undefined)
        return;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length > 0 && !seen.has(trimmed)) {
            seen.add(trimmed);
            out.push(trimmed);
        }
        return;
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            collectWhiteboardTexts(item, out, seen, depth + 1);
        }
        return;
    }
    if (typeof value === 'object') {
        const obj = value;
        for (const key of ['title', 'text', 'label', 'content', 'plainText', 'name']) {
            if (typeof obj[key] === 'string') {
                collectWhiteboardTexts(obj[key], out, seen, depth + 1);
            }
        }
        for (const key of ['pages', 'nodes', 'elements', 'children', 'shapes', 'items', 'data', 'openNodes']) {
            if (obj[key] !== undefined) {
                collectWhiteboardTexts(obj[key], out, seen, depth + 1);
            }
        }
    }
}
function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0)
        return '未知';
    if (bytes < 1024)
        return `${bytes} B`;
    if (bytes < 1024 * 1024)
        return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function buildMetadataMarkdown(info) {
    const lines = [
        `# ${info.title || info.id}`,
        '',
        `- **文件 ID**: \`${info.id}\``,
        `- **文件类型**: ${info.ext ? `.${info.ext}` : info.rawType || 'unknown'}`,
        `- **文件大小**: ${formatBytes(info.size)}`,
    ];
    if (info.updatedAt) {
        lines.push(`- **修改时间**: ${new Date(info.updatedAt).toISOString()}`);
    }
    if (info.url) {
        lines.push(`- **原始链接**: ${info.url}`);
    }
    lines.push('', `> ${info.reason}`);
    return lines.join('\n');
}
function findFirstFileInDir(dir) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isFile())
            return full;
        if (entry.isDirectory()) {
            const nested = findFirstFileInDir(full);
            if (nested)
                return nested;
        }
    }
    return undefined;
}
/**
 * DingTalk enterprise-identity user document adapter powered exclusively by official
 * `dws` CLI (`DingTalk-Real-AI/dingtalk-workspace-cli`).
 *
 * Only supports users who already belong to an existing DingTalk enterprise and isolates
 * multi-enterprise sessions by forwarding `--profile <corpId:userId>` per invocation.
 */
export class DingtalkDwsAdapter {
    id = 'dingtalk';
    configStore;
    execFile;
    timeoutMs;
    constructor(options) {
        this.configStore = options.configStore;
        this.execFile = options.execFile ?? execFileSafe;
        this.timeoutMs = options.timeoutMs ?? 25_000;
    }
    getCliPath() {
        return this.configStore.getEffectiveConfig().dingtalk.cliPath || 'dws';
    }
    getConfiguredProfile() {
        return this.configStore.getEffectiveConfig().dingtalk.profile.trim();
    }
    withProfileArgs(args) {
        const profile = this.getConfiguredProfile();
        if (!profile)
            return [...args];
        return [...args, '--profile', profile];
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
            // Best-effort chmod; ignore read-only system paths
        }
    }
    async runDws(args, options) {
        const cliPath = this.getCliPath();
        const finalArgs = options?.skipProfile ? [...args] : this.withProfileArgs(args);
        try {
            let res = await this.execFile(cliPath, finalArgs, { timeoutMs: options?.timeoutMs ?? this.timeoutMs });
            if (res.exitCode !== 0 && /eacces|permission denied/i.test(`${res.stderr} ${res.stdout}`)) {
                this.ensureExecutablePermission(cliPath);
                res = await this.execFile(cliPath, finalArgs, { timeoutMs: options?.timeoutMs ?? this.timeoutMs });
            }
            if (res.exitCode !== 0) {
                const rawErr = (res.stderr || res.stdout || `dws exited with code ${res.exitCode}`).trim();
                const classified = formatDwsError(rawErr);
                if (classified.isAuthError) {
                    throw new CloudocUpstreamError({
                        provider: 'dingtalk',
                        code: 'unauthenticated',
                        message: classified.message,
                        actionUrl: classified.isAdminBlocked ? DINGTALK_ADMIN_CONSOLE_URL : undefined,
                    });
                }
                if (classified.isRateLimited) {
                    throw new CloudocUpstreamError({
                        provider: 'dingtalk',
                        code: 'rate_limited',
                        message: classified.message,
                    });
                }
                throw new CloudocUpstreamError({
                    provider: 'dingtalk',
                    code: 'upstream_error',
                    message: classified.message,
                });
            }
            const parsed = parseCliJson(res.stdout);
            if (parsed &&
                typeof parsed === 'object' &&
                !Array.isArray(parsed) &&
                parsed.ok === false) {
                const classified = formatDwsError(res.stdout);
                throw new CloudocUpstreamError({
                    provider: 'dingtalk',
                    code: classified.isAuthError
                        ? 'unauthenticated'
                        : classified.isRateLimited
                            ? 'rate_limited'
                            : 'upstream_error',
                    message: classified.message,
                    actionUrl: classified.isAdminBlocked ? DINGTALK_ADMIN_CONSOLE_URL : undefined,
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
                    provider: 'dingtalk',
                    code: 'missing_cli',
                    message: `未检测到本地 dws CLI（"${cliPath}"），请先安装官方 dingtalk-workspace-cli 并使用已有钉钉企业账号登录。`,
                });
            }
            throw new CloudocUpstreamError({
                provider: 'dingtalk',
                code: 'upstream_error',
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }
    async listProfiles() {
        const cliPath = this.getCliPath();
        try {
            const res = await this.execFile(cliPath, ['profile', 'list', '--format', 'json'], { timeoutMs: 8_000 });
            if (res.exitCode !== 0)
                return [];
            return parseDwsProfiles(parseCliJson(res.stdout));
        }
        catch {
            return [];
        }
    }
    async installCli() {
        try {
            const res = await this.execFile('npm', ['install', '-g', 'dingtalk-workspace-cli@latest'], {
                timeoutMs: 180_000,
            });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'dws CLI 安装失败。').trim() };
            }
            this.ensureExecutablePermission(this.getCliPath());
            return {
                ok: true,
                message: 'dws CLI 安装成功，请点击「浏览器登录钉钉」并选择已有企业身份完成授权。',
            };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async loginCli() {
        const cliPath = this.getCliPath();
        const args = this.withProfileArgs(['auth', 'login']);
        try {
            const res = await this.execFile(cliPath, args, { timeoutMs: 300_000 });
            if (res.exitCode !== 0) {
                const rawErr = (res.stderr || res.stdout || 'dws auth login failed').trim();
                return {
                    ok: false,
                    message: formatDwsError(rawErr).message,
                };
            }
            return { ok: true, message: '钉钉企业账号授权成功（未修改终端默认 Profile）。' };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    ok: false,
                    message: `未检测到 ${cliPath}，请先点击「安装」或执行 ${DWS_INSTALL_COMMAND} 后再登录。`,
                };
            }
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async logoutCli() {
        const cliPath = this.getCliPath();
        const profile = this.getConfiguredProfile();
        const args = this.withProfileArgs(['auth', 'logout']);
        try {
            const res = await this.execFile(cliPath, args, { timeoutMs: 10_000 });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'dws auth logout failed').trim() };
            }
            return {
                ok: true,
                message: profile
                    ? `已退出钉钉企业 Profile（${profile}）的登录态，其他企业 Profile 保持不变。`
                    : '已退出钉钉 CLI 登录态。',
            };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async upgradeCli() {
        const cliPath = this.getCliPath();
        try {
            const selfRes = await this.execFile(cliPath, ['upgrade', '-y'], { timeoutMs: 180_000 });
            this.ensureExecutablePermission(cliPath);
            if (selfRes.exitCode === 0) {
                return { ok: true, message: 'dws CLI 已升级至最新版本，原有企业授权保持有效。' };
            }
        }
        catch {
            // Fallback to npm global upgrade below
        }
        try {
            const res = await this.execFile('npm', ['install', '-g', 'dingtalk-workspace-cli@latest'], {
                timeoutMs: 180_000,
            });
            this.ensureExecutablePermission(cliPath);
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'dws CLI 升级失败。').trim() };
            }
            return { ok: true, message: 'dws CLI 已升级至最新版本，原有企业授权保持有效。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async probe() {
        const cliPath = this.getCliPath();
        const configuredProfile = this.getConfiguredProfile();
        try {
            let verRes = await this.execFile(cliPath, ['--version'], { timeoutMs: 8_000 });
            if (verRes.exitCode !== 0 && /eacces|permission denied/i.test(`${verRes.stderr} ${verRes.stdout}`)) {
                this.ensureExecutablePermission(cliPath);
                verRes = await this.execFile(cliPath, ['--version'], { timeoutMs: 8_000 });
            }
            if (verRes.exitCode !== 0) {
                return {
                    provider: 'dingtalk',
                    state: 'error',
                    transport: 'dws CLI (Enterprise User OAuth)',
                    message: (verRes.stderr || verRes.stdout || 'dws CLI 执行异常').trim(),
                    installCommand: DWS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            const cliVersion = verRes.stdout.trim().split(/\r?\n/)[0]?.trim() || 'dws';
            const [statusRes, profiles] = await Promise.all([
                this.execFile(cliPath, this.withProfileArgs(['auth', 'status', '--format', 'json']), {
                    timeoutMs: 10_000,
                }),
                this.listProfiles(),
            ]);
            const parsed = parseCliJson(statusRes.stdout);
            const obj = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {};
            const data = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
                ? obj.data
                : obj;
            const statusFlag = String(data.status ?? obj.status ?? '').toLowerCase();
            const isAuthed = statusRes.exitCode === 0 &&
                (data.authenticated === true ||
                    obj.authenticated === true ||
                    data.logged_in === true ||
                    data.loggedIn === true ||
                    statusFlag === 'authenticated' ||
                    statusFlag === 'valid' ||
                    statusFlag === 'ready');
            if (isAuthed) {
                const userName = pickString(data, ['userName', 'user_name', 'user', 'name', 'nick']);
                const corpName = pickString(data, ['corpName', 'corp_name', 'orgName', 'org_name', 'corpId', 'corp_id']);
                const matchedProfile = (configuredProfile ? profiles.find((p) => p.id === configuredProfile) : undefined) ??
                    profiles.find((p) => p.isCurrent) ??
                    profiles[0];
                const accountLabel = [userName, corpName].filter(Boolean).join(' · ') ||
                    matchedProfile?.label ||
                    configuredProfile ||
                    '钉钉企业用户 (dws)';
                return {
                    provider: 'dingtalk',
                    state: 'connected',
                    transport: configuredProfile
                        ? `dws CLI (--profile ${configuredProfile})`
                        : 'dws CLI (Enterprise User OAuth)',
                    cliVersion,
                    accountLabel,
                    profiles,
                    installCommand: DWS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            const combinedErr = `${statusRes.stdout} ${statusRes.stderr}`.trim();
            const classified = formatDwsError(combinedErr);
            if (classified.isAdminBlocked || classified.isNoEnterprise) {
                return {
                    provider: 'dingtalk',
                    state: 'error',
                    transport: 'dws CLI (Enterprise User OAuth)',
                    cliVersion,
                    profiles,
                    message: classified.message,
                    actionUrl: classified.isAdminBlocked ? DINGTALK_ADMIN_CONSOLE_URL : undefined,
                    installCommand: DWS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            return {
                provider: 'dingtalk',
                state: 'unauthenticated',
                transport: 'dws CLI (Enterprise User OAuth)',
                cliVersion,
                profiles,
                message: '已安装 dws CLI，请点击「浏览器登录钉钉」并选择已有企业身份完成授权。',
                installCommand: 'dws auth login',
                checkedAt: Date.now(),
            };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    provider: 'dingtalk',
                    state: 'missing_cli',
                    transport: 'dws CLI (Enterprise User OAuth)',
                    message: '未检测到本地 dws CLI，请先安装官方 dingtalk-workspace-cli 并使用已有钉钉企业账号登录。',
                    installCommand: DWS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            return {
                provider: 'dingtalk',
                state: 'error',
                transport: 'dws CLI (Enterprise User OAuth)',
                message: error instanceof Error ? error.message : String(error),
                installCommand: DWS_INSTALL_COMMAND,
                checkedAt: Date.now(),
            };
        }
    }
    async listChildren(options) {
        const cfg = this.configStore.getEffectiveConfig().dingtalk;
        // Hierarchical drill-down into Wiki space, Org Drive space, or Personal Drive folder
        if (options.parentId) {
            if (options.driveId?.startsWith('wiki:')) {
                const workspaceId = options.driveId.slice('wiki:'.length);
                const args = ['wiki', 'node', 'list', '--workspace', workspaceId, '--limit', '50', '--format', 'json'];
                if (options.parentId !== workspaceId) {
                    args.push('--folder', options.parentId);
                }
                if (options.cursor) {
                    args.push('--cursor', options.cursor);
                }
                const raw = await this.runDws(args);
                const { rows, nextCursor } = extractRows(raw);
                return {
                    items: rows
                        .map((row) => normalizeDingtalkNode(row, {
                        fallbackParentId: options.parentId ?? null,
                        forcedDriveId: options.driveId,
                    }))
                        .filter((n) => n !== null),
                    nextCursor,
                };
            }
            if (options.driveId?.startsWith('space:')) {
                const spaceId = options.driveId.slice('space:'.length);
                const args = ['drive', 'list', '--space-id', spaceId, '--limit', '50', '--format', 'json'];
                if (options.parentId !== spaceId) {
                    args.push('--folder', options.parentId);
                }
                if (options.cursor) {
                    args.push('--cursor', options.cursor);
                }
                const raw = await this.runDws(args);
                const { rows, nextCursor } = extractRows(raw);
                return {
                    items: rows
                        .map((row) => normalizeDingtalkNode(row, {
                        fallbackParentId: options.parentId ?? null,
                        forcedDriveId: options.driveId,
                    }))
                        .filter((n) => n !== null),
                    nextCursor,
                };
            }
            const args = ['drive', 'list', '--folder', options.parentId, '--limit', '50', '--format', 'json'];
            if (options.cursor) {
                args.push('--cursor', options.cursor);
            }
            const raw = await this.runDws(args);
            const { rows, nextCursor } = extractRows(raw);
            return {
                items: rows
                    .map((row) => normalizeDingtalkNode(row, { fallbackParentId: options.parentId ?? null }))
                    .filter((n) => n !== null),
                nextCursor,
            };
        }
        // Root views
        if (options.view === 'recent') {
            const raw = await this.runDws(['drive', '+recent', '--format', 'json']);
            const { rows, nextCursor } = extractRows(raw);
            return {
                items: rows
                    .map((row) => normalizeDingtalkNode(row, { fallbackParentId: null }))
                    .filter((n) => n !== null),
                nextCursor,
            };
        }
        if (options.view === 'starred') {
            const args = ['drive', '+star-list', '--format', 'json'];
            if (options.cursor)
                args.push('--cursor', options.cursor);
            const raw = await this.runDws(args);
            const { rows, nextCursor } = extractRows(raw);
            return {
                items: rows
                    .map((row) => normalizeDingtalkNode(row, { fallbackParentId: null }))
                    .filter((n) => n !== null),
                nextCursor,
            };
        }
        if (options.view === 'shared') {
            const items = [];
            const [wikiRes, orgSpaceRes] = await Promise.allSettled([
                this.runDws(['wiki', 'space', 'list', '--type', 'orgWikiSpace', '--limit', '50', '--format', 'json']),
                this.runDws(['wiki', 'space', 'list', '--type', 'orgSpace', '--limit', '50', '--format', 'json']),
            ]);
            if (wikiRes.status === 'fulfilled') {
                const { rows } = extractRows(wikiRes.value);
                for (const row of rows) {
                    const wsId = pickString(row, ['workspaceId', 'workspace_id', 'spaceId', 'space_id', 'id']);
                    if (!wsId)
                        continue;
                    const node = normalizeDingtalkNode(row, {
                        fallbackParentId: null,
                        forcedKind: 'wiki',
                        forcedDriveId: `wiki:${wsId}`,
                        pathPrefix: '企业知识库',
                    });
                    if (node)
                        items.push(node);
                }
            }
            if (orgSpaceRes.status === 'fulfilled') {
                const { rows } = extractRows(orgSpaceRes.value);
                for (const row of rows) {
                    const spaceId = pickString(row, ['spaceId', 'space_id', 'workspaceId', 'workspace_id', 'id']);
                    if (!spaceId)
                        continue;
                    const node = normalizeDingtalkNode(row, {
                        fallbackParentId: null,
                        forcedKind: 'folder',
                        forcedDriveId: `space:${spaceId}`,
                        pathPrefix: '企业团队空间',
                    });
                    if (node)
                        items.push(node);
                }
            }
            if (wikiRes.status === 'rejected' && orgSpaceRes.status === 'rejected') {
                throw wikiRes.reason;
            }
            return { items };
        }
        // Default `my_docs`: personal drive root + optional personal wiki space (`myWikiSpace`)
        const driveArgs = [
            'drive',
            'list',
            '--limit',
            '50',
            '--order-by',
            'modifyTime',
            '--order',
            'desc',
            '--format',
            'json',
        ];
        if (options.cursor)
            driveArgs.push('--cursor', options.cursor);
        const raw = await this.runDws(driveArgs);
        const { rows, nextCursor } = extractRows(raw);
        const items = rows
            .map((row) => normalizeDingtalkNode(row, { fallbackParentId: null }))
            .filter((n) => n !== null);
        if (cfg.enableWiki && !options.cursor) {
            try {
                const myWikiRaw = await this.runDws(['wiki', 'space', 'list', '--type', 'myWikiSpace', '--format', 'json']);
                const { rows: wikiRows } = extractRows(myWikiRaw);
                for (const row of wikiRows) {
                    const wsId = pickString(row, ['workspaceId', 'workspace_id', 'spaceId', 'space_id', 'id']);
                    if (!wsId)
                        continue;
                    const node = normalizeDingtalkNode(row, {
                        fallbackParentId: null,
                        forcedKind: 'wiki',
                        forcedDriveId: `wiki:${wsId}`,
                        pathPrefix: '我的文档空间',
                    });
                    if (node && !items.some((existing) => existing.id === node.id)) {
                        items.push(node);
                    }
                }
            }
            catch {
                // Graceful degradation if personal wiki space listing fails
            }
        }
        return { items, nextCursor };
    }
    async search(options) {
        const raw = await this.runDws([
            'drive',
            'search',
            '--query',
            options.query,
            '--target',
            'all',
            '--limit',
            '30',
            '--format',
            'json',
        ]);
        const { rows, nextCursor } = extractRows(raw);
        const seen = new Set();
        const items = [];
        for (const row of rows) {
            const node = normalizeDingtalkNode(row, { fallbackParentId: null });
            if (!node || seen.has(node.id))
                continue;
            seen.add(node.id);
            items.push(node);
        }
        return { items, nextCursor };
    }
    async inspectFileInfo(request) {
        const url = request.url;
        try {
            const raw = await this.runDws(['drive', '+info', '--node', request.id, '--format', 'json']);
            const obj = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {};
            const data = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
                ? obj.data
                : obj;
            const title = pickString(data, ['name', 'title', 'fileName', 'file_name']);
            const rawType = pickString(data, ['docType', 'fileType', 'dentryType', 'nodeType', 'type', 'category']);
            const ext = cleanExt(data.extension ?? data.ext ?? data.fileExtension ?? data.suffix, title ?? '');
            const sizeRaw = data.size ?? data.fileSize ?? data.file_size;
            const size = typeof sizeRaw === 'number' ? sizeRaw : typeof sizeRaw === 'string' ? Number(sizeRaw) : undefined;
            const resolvedUrl = pickString(data, ['url', 'webUrl', 'web_url', 'docUrl']) ?? url;
            const updatedAt = parseTimestamp(data.modifiedTime ?? data.modifyTime ?? data.updatedAt);
            return {
                category: classifyDingtalkContent({ rawType, ext, url: resolvedUrl }),
                title,
                ext,
                size: Number.isFinite(size) ? size : undefined,
                url: resolvedUrl,
                updatedAt,
                rawType,
            };
        }
        catch (error) {
            if (error instanceof CloudocUpstreamError &&
                (error.code === 'unauthenticated' || error.code === 'missing_cli' || error.code === 'rate_limited')) {
                throw error;
            }
            const extFromUrl = url ? extname(url.split(/[?#]/)[0] ?? '').replace(/^\./, '').toLowerCase() : '';
            return {
                category: classifyDingtalkContent({ ext: extFromUrl, url }),
                ext: extFromUrl,
                url,
            };
        }
    }
    async readAdoc(nodeTarget, request, info) {
        const raw = await this.runDws(['doc', 'read', '--node', nodeTarget, '--content-format', 'markdown', '--format', 'json']);
        let content = '';
        let title = info.title;
        if (typeof raw === 'string') {
            content = raw;
        }
        else if (raw && typeof raw === 'object') {
            const obj = raw;
            const data = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
                ? obj.data
                : obj;
            const text = data.markdown ?? data.content ?? data.text ?? obj.markdown ?? obj.content;
            content = typeof text === 'string' ? text : JSON.stringify(data, null, 2);
            title = pickString(data, ['title', 'name']) ?? title;
        }
        return {
            provider: 'dingtalk',
            id: request.id,
            title,
            url: info.url ?? request.url,
            format: 'markdown',
            content,
            truncated: false,
            totalChars: content.length,
        };
    }
    async readAxls(nodeTarget, request, info) {
        const budget = request.maxChars ?? DEFAULT_MAX_CONTENT_CHARS;
        const sheetsRaw = await this.runDws(['sheet', 'list', '--node', nodeTarget, '--format', 'json']);
        const { rows: sheetRows } = extractRows(sheetsRaw);
        const warnings = [];
        const sections = [];
        let totalLen = 0;
        let truncated = false;
        const targetSheets = sheetRows.slice(0, MAX_SHEETS_TO_READ);
        if (sheetRows.length > MAX_SHEETS_TO_READ) {
            truncated = true;
            warnings.push(`工作簿共 ${sheetRows.length} 个工作表，仅读取前 ${MAX_SHEETS_TO_READ} 个工作表。`);
        }
        for (const sheet of targetSheets) {
            if (totalLen >= budget) {
                truncated = true;
                warnings.push('已达到字符读取上限，剩余工作表未展开。');
                break;
            }
            const sheetId = pickString(sheet, ['sheetId', 'sheet_id', 'id']);
            const sheetName = pickString(sheet, ['name', 'title']) ?? sheetId ?? 'Sheet';
            if (!sheetId)
                continue;
            const rangeRaw = await this.runDws([
                'sheet',
                'range',
                'get',
                '--node',
                nodeTarget,
                '--sheet-id',
                sheetId,
                '--range',
                DEFAULT_SHEET_RANGE,
                '--format',
                'json',
            ]);
            const obj = typeof rangeRaw === 'object' && rangeRaw !== null && !Array.isArray(rangeRaw)
                ? rangeRaw
                : {};
            const data = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
                ? obj.data
                : obj;
            if (data.hasMore === true || obj.hasMore === true) {
                truncated = true;
                warnings.push(`工作表「${sheetName}」仅截取 ${DEFAULT_SHEET_RANGE} 范围，仍有未返回单元格。`);
            }
            const rawCells = (data.cells ?? data.values ?? obj.cells ?? obj.values);
            const matrix = Array.isArray(rawCells)
                ? rawCells
                    .filter(Array.isArray)
                    .map((row) => row.map((cell) => {
                    if (cell && typeof cell === 'object' && !Array.isArray(cell)) {
                        const cellObj = cell;
                        return escapeMdCell(cellObj.value ?? cellObj.formattedValue ?? cellObj.rawValue ?? '');
                    }
                    return escapeMdCell(cell);
                }))
                    .filter((row) => row.some((c) => c.length > 0))
                : [];
            if (matrix.length > 0) {
                const [header, ...bodyRows] = matrix;
                const block = `## ${sheetName}\n\n${renderMarkdownTable(header, bodyRows)}`;
                sections.push(block);
                totalLen += block.length;
            }
            else {
                sections.push(`## ${sheetName}\n\n*(空工作表)*`);
            }
        }
        const content = sections.join('\n\n') || `*(工作簿「${info.title ?? request.id}」暂无可读内容)*`;
        return {
            provider: 'dingtalk',
            id: request.id,
            title: info.title,
            url: info.url ?? request.url,
            format: 'markdown',
            content,
            truncated,
            totalChars: content.length,
            ...(warnings.length > 0 ? { warnings } : {}),
        };
    }
    async readAitable(request, info) {
        const budget = request.maxChars ?? DEFAULT_MAX_CONTENT_CHARS;
        const tablesRaw = await this.runDws(['aitable', 'table', 'list', '--base-id', request.id, '--format', 'json']);
        const { rows: tableRows } = extractRows(tablesRaw);
        const warnings = [];
        const sections = [];
        let totalLen = 0;
        let truncated = false;
        const targetTables = tableRows.slice(0, MAX_AITABLE_TABLES_TO_READ);
        if (tableRows.length > MAX_AITABLE_TABLES_TO_READ) {
            truncated = true;
            warnings.push(`AI 表格共 ${tableRows.length} 张数据表，仅读取前 ${MAX_AITABLE_TABLES_TO_READ} 张表。`);
        }
        for (const tbl of targetTables) {
            if (totalLen >= budget) {
                truncated = true;
                warnings.push('已达到字符读取上限，剩余数据表未展开。');
                break;
            }
            const tableId = pickString(tbl, ['tableId', 'table_id', 'id']);
            const tableName = pickString(tbl, ['name', 'title']) ?? tableId ?? 'Table';
            if (!tableId)
                continue;
            const fieldDefs = Array.isArray(tbl.fields)
                ? tbl.fields
                : [];
            const fieldIdToName = new Map();
            for (const f of fieldDefs) {
                const fid = pickString(f, ['fieldId', 'field_id', 'id']);
                const fname = pickString(f, ['name', 'title']) ?? fid;
                if (fid && fname)
                    fieldIdToName.set(fid, fname);
            }
            const recordsRaw = await this.runDws([
                'aitable',
                'record',
                'list',
                '--base-id',
                request.id,
                '--table-id',
                tableId,
                '--limit',
                '50',
                '--format',
                'json',
            ]);
            const { rows: records, nextCursor } = extractRows(recordsRaw);
            if (nextCursor) {
                truncated = true;
                warnings.push(`数据表「${tableName}」记录超过 50 条，仅展示首页前 ${records.length} 条记录。`);
            }
            const keyOrder = [];
            if (fieldDefs.length > 0) {
                for (const f of fieldDefs) {
                    const fid = pickString(f, ['fieldId', 'field_id', 'id']) ?? pickString(f, ['name', 'title']);
                    if (fid && !keyOrder.includes(fid))
                        keyOrder.push(fid);
                }
            }
            for (const rec of records) {
                const fieldsObj = rec.fields && typeof rec.fields === 'object' && !Array.isArray(rec.fields)
                    ? rec.fields
                    : rec;
                for (const k of Object.keys(fieldsObj)) {
                    if (k === 'recordId' || k === 'id' || k === 'createdTime' || k === 'modifiedTime')
                        continue;
                    if (!keyOrder.includes(k))
                        keyOrder.push(k);
                }
            }
            if (records.length > 0 && keyOrder.length > 0) {
                const headers = keyOrder.map((k) => fieldIdToName.get(k) ?? k);
                const tableMatrix = records.map((rec) => {
                    const fieldsObj = rec.fields && typeof rec.fields === 'object' && !Array.isArray(rec.fields)
                        ? rec.fields
                        : rec;
                    return keyOrder.map((k) => {
                        const byId = fieldsObj[k];
                        if (byId !== undefined)
                            return escapeMdCell(byId);
                        const mappedName = fieldIdToName.get(k);
                        return mappedName ? escapeMdCell(fieldsObj[mappedName]) : '';
                    });
                });
                const block = `## ${tableName}\n\n${renderMarkdownTable(headers, tableMatrix)}`;
                sections.push(block);
                totalLen += block.length;
            }
            else {
                sections.push(`## ${tableName}\n\n*(暂无记录)*`);
            }
        }
        const content = sections.join('\n\n') || `*(AI 表格「${info.title ?? request.id}」暂无可读记录)*`;
        return {
            provider: 'dingtalk',
            id: request.id,
            title: info.title,
            url: info.url ?? request.url,
            format: 'markdown',
            content,
            truncated,
            totalChars: content.length,
            ...(warnings.length > 0 ? { warnings } : {}),
        };
    }
    async readMind(nodeTarget, request, info) {
        const raw = await this.runDws(['mind', 'node', 'list', '--node', nodeTarget, '--format', 'json']);
        const { rows } = extractRows(raw);
        const outline = formatMindNodesToMarkdown(rows);
        const heading = info.title ? `# ${info.title}\n\n` : '';
        const content = outline ? `${heading}${outline}` : `${heading}*(脑图暂无主题节点)*`;
        return {
            provider: 'dingtalk',
            id: request.id,
            title: info.title,
            url: info.url ?? request.url,
            format: 'markdown',
            content,
            truncated: false,
            totalChars: content.length,
        };
    }
    async readWhiteboard(nodeTarget, request, info) {
        const raw = await this.runDws(['whiteboard', 'query', '--node', nodeTarget, '--view', 'all', '--format', 'json']);
        const texts = [];
        collectWhiteboardTexts(raw, texts, new Set());
        const heading = info.title ? `# ${info.title}\n\n` : '';
        const body = texts.length > 0
            ? texts.map((t) => `- ${t}`).join('\n')
            : '*(独立白板未提取到可读文本节点)*';
        const content = `${heading}${body}`;
        return {
            provider: 'dingtalk',
            id: request.id,
            title: info.title,
            url: info.url ?? request.url,
            format: 'markdown',
            content,
            truncated: false,
            totalChars: content.length,
        };
    }
    async readStoredFile(request, info) {
        const ext = info.ext.toLowerCase();
        if (typeof info.size === 'number' && info.size > MAX_DINGTALK_DOWNLOAD_BYTES) {
            const warning = `文件大小（${formatBytes(info.size)}）超过 20 MB 下载上限，已跳过下载仅返回元数据。`;
            const content = buildMetadataMarkdown({
                title: info.title,
                id: request.id,
                ext,
                rawType: info.rawType,
                size: info.size,
                url: info.url ?? request.url,
                updatedAt: info.updatedAt,
                reason: warning,
            });
            return {
                provider: 'dingtalk',
                id: request.id,
                title: info.title,
                url: info.url ?? request.url,
                format: 'markdown',
                content,
                truncated: true,
                totalChars: content.length,
                warnings: [warning],
            };
        }
        if (ext === 'pdf' || PURE_BINARY_EXTENSIONS.has(ext)) {
            const warning = ext === 'pdf'
                ? '暂不支持直接解析 PDF 二进制流，已返回文件元数据；可在钉钉中转为在线文档或直接通过原始链接查看。'
                : `文件类型（.${ext || info.rawType || 'binary'}）为非纯文本二进制资源，已跳过下载仅返回元数据摘要。`;
            const content = buildMetadataMarkdown({
                title: info.title,
                id: request.id,
                ext,
                rawType: info.rawType,
                size: info.size,
                url: info.url ?? request.url,
                updatedAt: info.updatedAt,
                reason: warning,
            });
            return {
                provider: 'dingtalk',
                id: request.id,
                title: info.title,
                url: info.url ?? request.url,
                format: 'markdown',
                content,
                truncated: false,
                totalChars: content.length,
                warnings: [warning],
            };
        }
        const tempDir = mkdtempSync(join(tmpdir(), 'dsh-dws-'));
        try {
            await this.runDws(['drive', 'download', '--node', request.id, '--output', tempDir, '--overwrite'], { timeoutMs: Math.max(this.timeoutMs, 60_000) });
            const downloadedPath = findFirstFileInDir(tempDir);
            if (!downloadedPath) {
                throw new CloudocUpstreamError({
                    provider: 'dingtalk',
                    code: 'upstream_error',
                    message: '钉盘文件下载完成后未找到目标文件。',
                });
            }
            const st = statSync(downloadedPath);
            const actualExt = ext || extname(downloadedPath).replace(/^\./, '').toLowerCase();
            if (st.size > MAX_DINGTALK_DOWNLOAD_BYTES) {
                const warning = `下载文件实际大小（${formatBytes(st.size)}）超过 20 MB 上限，已跳过解析。`;
                const content = buildMetadataMarkdown({
                    title: info.title,
                    id: request.id,
                    ext: actualExt,
                    rawType: info.rawType,
                    size: st.size,
                    url: info.url ?? request.url,
                    updatedAt: info.updatedAt,
                    reason: warning,
                });
                return {
                    provider: 'dingtalk',
                    id: request.id,
                    title: info.title,
                    url: info.url ?? request.url,
                    format: 'markdown',
                    content,
                    truncated: true,
                    totalChars: content.length,
                    warnings: [warning],
                };
            }
            const buf = readFileSync(downloadedPath);
            if (actualExt === 'docx' || actualExt === 'xlsx' || actualExt === 'pptx') {
                const extracted = extractOoxmlText(actualExt, buf);
                if (!extracted) {
                    const warning = `未能从 .${actualExt} 文档中提取出文本内容，请直接打开原文档查看。`;
                    const fallbackContent = buildMetadataMarkdown({
                        title: info.title,
                        id: request.id,
                        ext: actualExt,
                        rawType: info.rawType,
                        size: st.size,
                        url: info.url ?? request.url,
                        updatedAt: info.updatedAt,
                        reason: warning,
                    });
                    return {
                        provider: 'dingtalk',
                        id: request.id,
                        title: info.title,
                        url: info.url ?? request.url,
                        format: 'markdown',
                        content: fallbackContent,
                        truncated: false,
                        totalChars: fallbackContent.length,
                        warnings: [warning],
                    };
                }
                return {
                    provider: 'dingtalk',
                    id: request.id,
                    title: info.title,
                    url: info.url ?? request.url,
                    format: 'markdown',
                    content: extracted,
                    truncated: false,
                    totalChars: extracted.length,
                };
            }
            // Guard against unexpected binary files lacking known extension
            const sample = buf.subarray(0, Math.min(buf.length, 4096));
            const hasNullByte = sample.includes(0);
            if (hasNullByte) {
                const warning = '检测到二进制文件内容，无法以纯文本读取，已返回文件元数据摘要。';
                const content = buildMetadataMarkdown({
                    title: info.title,
                    id: request.id,
                    ext: actualExt,
                    rawType: info.rawType,
                    size: st.size,
                    url: info.url ?? request.url,
                    updatedAt: info.updatedAt,
                    reason: warning,
                });
                return {
                    provider: 'dingtalk',
                    id: request.id,
                    title: info.title,
                    url: info.url ?? request.url,
                    format: 'markdown',
                    content,
                    truncated: false,
                    totalChars: content.length,
                    warnings: [warning],
                };
            }
            const text = buf.toString('utf8');
            return {
                provider: 'dingtalk',
                id: request.id,
                title: info.title,
                url: info.url ?? request.url,
                format: actualExt === 'md' || actualExt === 'markdown' ? 'markdown' : 'plain',
                content: text,
                truncated: false,
                totalChars: text.length,
            };
        }
        finally {
            try {
                rmSync(tempDir, { recursive: true, force: true });
            }
            catch {
                // Best-effort cleanup
            }
        }
    }
    async readContent(request) {
        const info = await this.inspectFileInfo(request);
        const nodeTarget = info.url ?? request.url ?? request.id;
        switch (info.category) {
            case 'axls':
                return this.readAxls(nodeTarget, request, info);
            case 'able':
                return this.readAitable(request, info);
            case 'amind':
                return this.readMind(nodeTarget, request, info);
            case 'adraw':
                return this.readWhiteboard(nodeTarget, request, info);
            case 'stored':
                return this.readStoredFile(request, info);
            case 'adoc':
            default:
                return this.readAdoc(nodeTarget, request, info);
        }
    }
}
//# sourceMappingURL=dingtalk-dws.js.map