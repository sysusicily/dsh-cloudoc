/**
 * Host entry point for `@sysusicily/dsh-cloudoc`.
 */
import type { Context } from '@deepseek-ai/cordis'
import { DingtalkDwsAdapter } from './adapters/dingtalk-dws.js'
import { FeishuPersonalAdapter } from './adapters/feishu-personal.js'
import { QqdocsMcpAdapter } from './adapters/qqdocs-mcp.js'
import { WpsKdocsAdapter } from './adapters/wps-kdocs.js'
import { CloudocConfigStore, resolveProfileDirectory } from './config.js'
import { CloudocRemote, type CloudocRemoteOptions } from './remote.js'

export const name = '@sysusicily/dsh-cloudoc'

export const inject = [] as const

export function apply(ctx: Context, config?: CloudocRemoteOptions): CloudocRemote {
  const profileDir = config?.profileDir ?? resolveProfileDirectory(ctx)
  const configStore = config?.configStore ?? new CloudocConfigStore({ profileDir })
  const providers = config?.providers ?? [
    new QqdocsMcpAdapter({ configStore }),
    new WpsKdocsAdapter({ configStore }),
    new FeishuPersonalAdapter({ configStore }),
    new DingtalkDwsAdapter({ configStore }),
  ]
  return new CloudocRemote(ctx, {
    ...config,
    profileDir,
    configStore,
    providers,
  })
}

export default class CloudocPlugin {
  static inject = inject
  readonly remote: CloudocRemote

  constructor(ctx: Context, config?: CloudocRemoteOptions) {
    this.remote = apply(ctx, config)
  }
}

export { CloudocConfigStore, CloudocRemote }
export type { CloudocRemoteOptions }
