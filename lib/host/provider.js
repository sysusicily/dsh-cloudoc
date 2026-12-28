import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
export class CloudocUpstreamError extends Error {
    provider;
    code;
    status;
    actionUrl;
    constructor(options) {
        super(options.message);
        this.name = 'CloudocUpstreamError';
        this.provider = options.provider;
        this.code = options.code;
        this.status = options.status;
        this.actionUrl = options.actionUrl;
    }
    toProviderError() {
        return {
            provider: this.provider,
            code: this.code,
            message: this.message,
            actionUrl: this.actionUrl,
        };
    }
}
function extraCliDirs() {
    const home = homedir();
    if (process.platform === 'win32') {
        return [join(home, '.local', 'bin'), join(home, 'AppData', 'Roaming', 'npm')];
    }
    return [
        join(home, '.local', 'bin'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
        join(home, '.npm-global', 'bin'),
        join(home, '.volta', 'bin'),
    ];
}
/**
 * Resolve bare CLI names (such as `kdocs-cli` or `lark-cli`) across common user install
 * directories like `~/.local/bin` even when GUI/daemon hosts launch with a minimal PATH.
 */
export function resolveCliBinary(command, env = process.env) {
    const extras = extraCliDirs();
    const existingPath = env.PATH ?? '';
    const pathParts = existingPath.split(delimiter).filter(Boolean);
    const mergedPath = [...pathParts];
    for (const dir of extras) {
        if (!mergedPath.includes(dir))
            mergedPath.push(dir);
    }
    const mergedEnv = { ...env, PATH: mergedPath.join(delimiter) };
    if (isAbsolute(command) || command.includes('/') || command.includes('\\')) {
        return { binary: command, env: mergedEnv };
    }
    for (const dir of mergedPath) {
        const candidate = join(dir, command);
        if (existsSync(candidate)) {
            return { binary: candidate, env: mergedEnv };
        }
    }
    return { binary: command, env: mergedEnv };
}
/**
 * Safe subprocess execution helper: always uses `execFile` with explicit argument arrays
 * and `shell: false` to prevent command injection.
 */
export const execFileSafe = (command, args, options) => {
    const resolved = resolveCliBinary(command, options?.env ?? process.env);
    return new Promise((resolve, reject) => {
        const child = execFile(resolved.binary, args, {
            shell: false,
            timeout: options?.timeoutMs ?? 20_000,
            maxBuffer: 8 * 1024 * 1024,
            env: resolved.env,
        }, (error, stdout, stderr) => {
            if (!error) {
                resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), exitCode: 0 });
                return;
            }
            const errObj = error;
            if (errObj.code === 'ENOENT') {
                reject(errObj);
                return;
            }
            resolve({
                stdout: String(stdout ?? ''),
                stderr: String(stderr ?? '') || error.message,
                exitCode: typeof errObj.code === 'number' ? errObj.code : 1,
            });
        });
        if (options?.stdin !== undefined && child.stdin) {
            child.stdin.write(options.stdin);
            child.stdin.end();
        }
    });
};
export function truncateContent(text, maxChars) {
    const totalChars = text.length;
    if (totalChars <= maxChars) {
        return { content: text, truncated: false, totalChars };
    }
    return {
        content: `${text.slice(0, maxChars)}\n\n...[truncated ${totalChars - maxChars} characters]`,
        truncated: true,
        totalChars,
    };
}
//# sourceMappingURL=provider.js.map