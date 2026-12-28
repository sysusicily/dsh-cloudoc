import { chmodSync, existsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CloudocUpstreamError, execFileSafe, resolveCliBinary, } from '../provider.js';
export const KDOCS_INSTALL_COMMAND = 'curl -fsSL https://raw.githubusercontent.com/kdocs-app/kdocs-skill/master/scripts/setup.sh -o /tmp/setup.sh && bash /tmp/setup.sh';
function mapWpsKind(rawType, title) {
    const s = String(rawType ?? '').toLowerCase();
    const lower = title.toLowerCase();
    if (s === 'folder' || s === 'dir' || s === 'd')
        return 'folder';
    if (s.includes('sheet') ||
        s === 'et' ||
        s === 'ksheet' ||
        s === 'dbsheet' ||
        lower.endsWith('.xlsx') ||
        lower.endsWith('.xls')) {
        return 'sheet';
    }
    if (s.includes('ppt') || s === 'wpp' || lower.endsWith('.pptx') || lower.endsWith('.ppt')) {
        return 'slide';
    }
    if (s.includes('wiki') || s === 'kwiki')
        return 'wiki';
    if (s === 'file' ||
        s === 'f' ||
        s === 'otl' ||
        s === 'wps' ||
        s === 'pdf' ||
        s.includes('doc') ||
        lower.endsWith('.docx') ||
        lower.endsWith('.otl') ||
        lower.endsWith('.md') ||
        lower.endsWith('.pdf')) {
        return 'doc';
    }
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
function extractRows(payload) {
    if (Array.isArray(payload)) {
        return { rows: payload.filter((x) => !!x && typeof x === 'object') };
    }
    if (!payload || typeof payload !== 'object')
        return { rows: [] };
    const obj = payload;
    const data = obj.data && typeof obj.data === 'object' ? obj.data : obj;
    const list = data.items ?? data.files ?? data.list ?? obj.items ?? obj.files ?? [];
    const rows = Array.isArray(list)
        ? list.filter((x) => !!x && typeof x === 'object')
        : [];
    const cursorRaw = data.next_page_token ?? data.nextPageToken ?? data.next_cursor ?? data.next_offset;
    const nextCursor = cursorRaw !== undefined && String(cursorRaw).length > 0 ? String(cursorRaw) : undefined;
    return { rows, nextCursor };
}
function normalizeWpsNode(row, fallbackParentId) {
    const idRaw = row.id ?? row.file_id ?? row.fileId ?? row.file_token;
    if (typeof idRaw !== 'string' && typeof idRaw !== 'number')
        return null;
    const id = String(idRaw).trim();
    if (!id)
        return null;
    const titleRaw = row.name ?? row.fname ?? row.title ?? row.file_name ?? id;
    const title = String(titleRaw).trim() || id;
    const kind = mapWpsKind(row.type ?? row.ftype ?? row.file_type ?? row.ext, title);
    const parentRaw = row.parent_id ?? row.parentId ?? fallbackParentId;
    const parentId = typeof parentRaw === 'string' && parentRaw.trim().length > 0 ? parentRaw.trim() : null;
    const driveRaw = row.drive_id ?? row.driveId;
    const urlRaw = row.link_url ?? row.url ?? row.share_url ?? row.web_url;
    const pathRaw = row.path ?? row.path_name ?? row.folder_path;
    return {
        provider: 'wps',
        id,
        parentId,
        driveId: typeof driveRaw === 'string' || typeof driveRaw === 'number' ? String(driveRaw) : undefined,
        kind,
        title,
        url: typeof urlRaw === 'string' && urlRaw.length > 0 ? urlRaw : undefined,
        updatedAt: parseTimestamp(row.mtime ?? row.modified_time ?? row.updated_at ?? row.ctime),
        pathLabel: typeof pathRaw === 'string' && pathRaw.length > 0 ? pathRaw : undefined,
    };
}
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
                // continue
            }
        }
        return trimmed;
    }
}
/**
 * WPS KDocs personal edition adapter powered exclusively by official `kdocs-cli`
 * (`kdocs-app/kdocs-skill`, OS Keychain credential storage, no enterprise certification needed).
 */
export class WpsKdocsAdapter {
    id = 'wps';
    configStore;
    execFile;
    timeoutMs;
    constructor(options) {
        this.configStore = options.configStore;
        this.execFile = options.execFile ?? execFileSafe;
        this.timeoutMs = options.timeoutMs ?? 20_000;
    }
    getCliPath() {
        return this.configStore.getEffectiveConfig().wps.cliPath || 'kdocs-cli';
    }
    async runCli(args) {
        const cliPath = this.getCliPath();
        try {
            let res = await this.execFile(cliPath, args, { timeoutMs: this.timeoutMs });
            if (res.exitCode !== 0 && /eacces|permission denied/i.test(`${res.stderr} ${res.stdout}`)) {
                this.ensureExecutablePermission(cliPath);
                res = await this.execFile(cliPath, args, { timeoutMs: this.timeoutMs });
            }
            if (res.exitCode !== 0) {
                const errText = (res.stderr || res.stdout || `kdocs-cli exited with code ${res.exitCode}`).trim();
                const lower = errText.toLowerCase();
                if (lower.includes('unauth') || lower.includes('token') || lower.includes('login') || lower.includes('401')) {
                    throw new CloudocUpstreamError({
                        provider: 'wps',
                        code: 'unauthenticated',
                        message: errText,
                    });
                }
                if (lower.includes('429') || lower.includes('rate') || lower.includes('limit')) {
                    throw new CloudocUpstreamError({
                        provider: 'wps',
                        code: 'rate_limited',
                        message: errText,
                    });
                }
                throw new CloudocUpstreamError({
                    provider: 'wps',
                    code: 'upstream_error',
                    message: errText,
                });
            }
            return parseCliJson(res.stdout);
        }
        catch (error) {
            if (error instanceof CloudocUpstreamError)
                throw error;
            const code = error?.code;
            if (code === 'ENOENT') {
                throw new CloudocUpstreamError({
                    provider: 'wps',
                    code: 'missing_cli',
                    message: `未检测到本地 kdocs-cli（"${cliPath}"），请先安装官方 kdocs-cli 并登录个人账号。`,
                });
            }
            throw new CloudocUpstreamError({
                provider: 'wps',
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
            // Best-effort chmod; ignore if binary is in a read-only system path
        }
    }
    async installCli() {
        const scriptPath = join(tmpdir(), 'dsh-kdocs-setup.sh');
        try {
            const dl = await this.execFile('curl', ['-fsSL', 'https://raw.githubusercontent.com/kdocs-app/kdocs-skill/master/scripts/setup.sh', '-o', scriptPath], { timeoutMs: 60_000 });
            if (dl.exitCode !== 0) {
                return {
                    ok: false,
                    message: (dl.stderr || dl.stdout || '下载 kdocs-cli 安装脚本失败，请检查网络连接。').trim(),
                };
            }
            const run = await this.execFile('bash', [scriptPath], { timeoutMs: 180_000 });
            if (run.exitCode !== 0) {
                return {
                    ok: false,
                    message: (run.stderr || run.stdout || 'kdocs-cli 安装脚本执行失败。').trim(),
                };
            }
            this.ensureExecutablePermission(this.getCliPath());
            return { ok: true, message: 'kdocs-cli 安装成功，现在可以点击「浏览器登录 WPS」完成个人账号授权。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
        finally {
            try {
                unlinkSync(scriptPath);
            }
            catch {
                // Ignore temp file cleanup errors
            }
        }
    }
    async loginCli() {
        const cliPath = this.getCliPath();
        try {
            const res = await this.execFile(cliPath, ['auth', 'login'], { timeoutMs: 300_000 });
            if (res.exitCode !== 0) {
                return {
                    ok: false,
                    message: (res.stderr || res.stdout || 'kdocs-cli auth login failed').trim(),
                };
            }
            return { ok: true, message: 'WPS 个人账号授权成功，凭据已保存至系统钥匙串。' };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    ok: false,
                    message: `未检测到 ${cliPath}，请先在终端执行安装命令后再点击登录。`,
                };
            }
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async logoutCli() {
        const cliPath = this.getCliPath();
        try {
            const res = await this.execFile(cliPath, ['auth', 'logout'], { timeoutMs: 10_000 });
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'logout failed').trim() };
            }
            return { ok: true, message: '已从系统钥匙串移除 WPS 登录凭据。' };
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async upgradeCli() {
        const cliPath = this.getCliPath();
        try {
            const res = await this.execFile(cliPath, ['upgrade', '--yes'], { timeoutMs: 120_000 });
            // Upstream `kdocs-cli upgrade` may overwrite the binary with 0644 (missing +x); restore 0755 unconditionally.
            this.ensureExecutablePermission(cliPath);
            if (res.exitCode !== 0) {
                return { ok: false, message: (res.stderr || res.stdout || 'kdocs-cli upgrade failed').trim() };
            }
            return { ok: true, message: res.stdout.trim() || 'kdocs-cli 已升级至最新版本。' };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return { ok: false, message: `未检测到 ${cliPath}，请先运行安装脚本。` };
            }
            return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
    }
    async probe() {
        const cliPath = this.getCliPath();
        try {
            let versionRes = await this.execFile(cliPath, ['version'], { timeoutMs: 8_000 });
            if (versionRes.exitCode !== 0 &&
                /eacces|permission denied/i.test(`${versionRes.stderr} ${versionRes.stdout}`)) {
                this.ensureExecutablePermission(cliPath);
                versionRes = await this.execFile(cliPath, ['version'], { timeoutMs: 8_000 });
            }
            if (versionRes.exitCode !== 0) {
                return {
                    provider: 'wps',
                    state: 'error',
                    transport: 'kdocs-cli (Keychain)',
                    message: (versionRes.stderr || versionRes.stdout || 'kdocs-cli 执行异常').trim(),
                    installCommand: KDOCS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            const cliVersion = versionRes.stdout.trim() || 'kdocs-cli';
            const authRes = await this.execFile(cliPath, ['auth', 'status'], { timeoutMs: 8_000 });
            const authJson = parseCliJson(authRes.stdout);
            if (authJson && authJson.authenticated === true) {
                return {
                    provider: 'wps',
                    state: 'connected',
                    transport: 'kdocs-cli (Keychain)',
                    cliVersion,
                    accountLabel: authJson.user || 'WPS 个人账号 (Keychain)',
                    installCommand: KDOCS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            return {
                provider: 'wps',
                state: 'unauthenticated',
                transport: 'kdocs-cli (Keychain)',
                cliVersion,
                message: '已安装 kdocs-cli，请点击「浏览器登录 WPS」完成个人账号授权。',
                installCommand: 'kdocs-cli auth login',
                checkedAt: Date.now(),
            };
        }
        catch (error) {
            const code = error?.code;
            if (code === 'ENOENT') {
                return {
                    provider: 'wps',
                    state: 'missing_cli',
                    transport: 'kdocs-cli (Keychain)',
                    message: '未检测到本地 kdocs-cli，请复制上方命令安装后完成个人账号登录。',
                    installCommand: KDOCS_INSTALL_COMMAND,
                    checkedAt: Date.now(),
                };
            }
            return {
                provider: 'wps',
                state: 'error',
                transport: 'kdocs-cli (Keychain)',
                message: error instanceof Error ? error.message : String(error),
                installCommand: KDOCS_INSTALL_COMMAND,
                checkedAt: Date.now(),
            };
        }
    }
    async listChildren(options) {
        let action = 'list-my-files';
        const payload = { page_size: 50 };
        if (options.cursor)
            payload.page_token = options.cursor;
        if (options.view === 'recent' && !options.parentId) {
            action = 'list-latest-items';
        }
        else if (options.view === 'starred' && !options.parentId) {
            action = 'list-star-items';
        }
        else if (options.parentId) {
            action = 'list-files';
            payload.parent_id = options.parentId;
            if (options.driveId)
                payload.drive_id = options.driveId;
        }
        else {
            payload.order = 'desc';
            payload.order_by = 'mtime';
        }
        const raw = await this.runCli(['drive', action, '--args', JSON.stringify(payload)]);
        const { rows, nextCursor } = extractRows(raw);
        return {
            items: rows
                .map((row) => normalizeWpsNode(row, options.parentId ?? null))
                .filter((n) => n !== null),
            nextCursor,
        };
    }
    async search(options) {
        const payload = { keyword: options.query, page_size: 30 };
        const raw = await this.runCli(['drive', 'search-files', '--args', JSON.stringify(payload)]);
        const { rows, nextCursor } = extractRows(raw);
        return {
            items: rows.map((row) => normalizeWpsNode(row, null)).filter((n) => n !== null),
            nextCursor,
        };
    }
    async readContent(request) {
        const payload = {
            file_id: request.id,
            format: 'markdown',
            ...(request.url ? { url: request.url } : {}),
        };
        let raw = await this.runCli(['drive', 'read-file', '--args', JSON.stringify(payload)]);
        if (raw && typeof raw === 'object') {
            const obj = raw;
            const data = obj.data && typeof obj.data === 'object' ? obj.data : obj;
            if (data.status === 'pending' && typeof data.task_id === 'string') {
                raw = await this.runCli([
                    'drive',
                    'read-file',
                    '--args',
                    JSON.stringify({ ...payload, task_id: data.task_id }),
                ]);
            }
        }
        let content = '';
        let title;
        let warnings;
        if (typeof raw === 'string') {
            content = raw;
        }
        else if (raw && typeof raw === 'object') {
            const obj = raw;
            const data = obj.data && typeof obj.data === 'object' ? obj.data : obj;
            const text = data.content ?? data.markdown ?? data.text;
            content = typeof text === 'string' ? text : JSON.stringify(data, null, 2);
            if (typeof data.title === 'string')
                title = data.title;
            if (Array.isArray(data.warnings)) {
                warnings = data.warnings.map((w) => String(w));
            }
        }
        return {
            provider: 'wps',
            id: request.id,
            title,
            url: request.url,
            format: 'markdown',
            content,
            truncated: false,
            totalChars: content.length,
            warnings,
        };
    }
}
//# sourceMappingURL=wps-kdocs.js.map