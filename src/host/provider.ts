import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import type {
  CloudocNode,
  CloudocProviderError,
  CloudocProviderId,
  CloudocProviderStatus,
  CloudocReadRequest,
  CloudocReadResult,
  CloudocView,
} from '../shared/protocol.js'

export type CloudocErrorCode = CloudocProviderError['code']

export class CloudocUpstreamError extends Error {
  readonly provider: CloudocProviderId
  readonly code: CloudocErrorCode
  readonly status?: number
  readonly actionUrl?: string

  constructor(options: {
    provider: CloudocProviderId
    code: CloudocErrorCode
    message: string
    status?: number
    actionUrl?: string
  }) {
    super(options.message)
    this.name = 'CloudocUpstreamError'
    this.provider = options.provider
    this.code = options.code
    this.status = options.status
    this.actionUrl = options.actionUrl
  }

  toProviderError(): CloudocProviderError {
    return {
      provider: this.provider,
      code: this.code,
      message: this.message,
      actionUrl: this.actionUrl,
    }
  }
}

export interface ProviderListOptions {
  parentId?: string | null
  driveId?: string
  view: CloudocView
  cursor?: string
}

export interface ProviderListPage {
  items: CloudocNode[]
  nextCursor?: string
}

export interface ProviderSearchOptions {
  query: string
  view?: CloudocView
}

export interface CloudocProvider {
  readonly id: CloudocProviderId
  probe(): Promise<CloudocProviderStatus>
  listChildren(options: ProviderListOptions): Promise<ProviderListPage>
  search(options: ProviderSearchOptions): Promise<ProviderListPage>
  readContent(request: CloudocReadRequest): Promise<CloudocReadResult>
  getCacheTtlMs?(): number | undefined
  installCli?(): Promise<{ ok: boolean; message: string }>
  loginCli?(): Promise<{ ok: boolean; message: string }>
  logoutCli?(): Promise<{ ok: boolean; message: string }>
  upgradeCli?(): Promise<{ ok: boolean; message: string }>
}

export interface ExecFileResult {
  stdout: string
  stderr: string
  exitCode: number
}

export type ExecFileFn = (
  command: string,
  args: string[],
  options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv; stdin?: string },
) => Promise<ExecFileResult>

function extraCliDirs(): string[] {
  const home = homedir()
  if (process.platform === 'win32') {
    return [join(home, '.local', 'bin'), join(home, 'AppData', 'Roaming', 'npm')]
  }
  return [
    join(home, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    join(home, '.npm-global', 'bin'),
    join(home, '.volta', 'bin'),
  ]
}

/**
 * Resolve bare CLI names (such as `kdocs-cli` or `lark-cli`) across common user install
 * directories like `~/.local/bin` even when GUI/daemon hosts launch with a minimal PATH.
 */
export function resolveCliBinary(command: string, env: NodeJS.ProcessEnv = process.env): {
  binary: string
  env: NodeJS.ProcessEnv
} {
  const extras = extraCliDirs()
  const existingPath = env.PATH ?? ''
  const pathParts = existingPath.split(delimiter).filter(Boolean)
  const mergedPath = [...pathParts]
  for (const dir of extras) {
    if (!mergedPath.includes(dir)) mergedPath.push(dir)
  }
  const mergedEnv: NodeJS.ProcessEnv = { ...env, PATH: mergedPath.join(delimiter) }

  if (isAbsolute(command) || command.includes('/') || command.includes('\\')) {
    return { binary: command, env: mergedEnv }
  }

  for (const dir of mergedPath) {
    const candidate = join(dir, command)
    if (existsSync(candidate)) {
      return { binary: candidate, env: mergedEnv }
    }
  }

  return { binary: command, env: mergedEnv }
}

/**
 * Safe subprocess execution helper: always uses `execFile` with explicit argument arrays
 * and `shell: false` to prevent command injection.
 */
export const execFileSafe: ExecFileFn = (command, args, options) => {
  const resolved = resolveCliBinary(command, options?.env ?? process.env)
  return new Promise((resolve, reject) => {
    const child = execFile(
      resolved.binary,
      args,
      {
        shell: false,
        timeout: options?.timeoutMs ?? 20_000,
        maxBuffer: 8 * 1024 * 1024,
        env: resolved.env,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), exitCode: 0 })
          return
        }
        const errObj = error as NodeJS.ErrnoException & { code?: string | number }
        if (errObj.code === 'ENOENT') {
          reject(errObj)
          return
        }
        resolve({
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? '') || error.message,
          exitCode: typeof errObj.code === 'number' ? errObj.code : 1,
        })
      },
    )
    if (options?.stdin !== undefined && child.stdin) {
      child.stdin.write(options.stdin)
      child.stdin.end()
    }
  })
}

export function truncateContent(
  text: string,
  maxChars: number,
): { content: string; truncated: boolean; totalChars: number } {
  const totalChars = text.length
  if (totalChars <= maxChars) {
    return { content: text, truncated: false, totalChars }
  }
  return {
    content: `${text.slice(0, maxChars)}\n\n...[truncated ${totalChars - maxChars} characters]`,
    truncated: true,
    totalChars,
  }
}
