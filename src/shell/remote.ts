import type {
  InvocationDescriptor,
  RemoteResult,
  TypertCodec,
  TypertRemoteContribution,
  TypertRemoteNamespace,
} from '@deepseek-ai/dsh-typert-protocol'
import type {
  ClearCacheResult,
  CloudocCitation,
  CloudocListRequest,
  CloudocListResult,
  CloudocProbeReport,
  CloudocProviderId,
  CloudocPublicSettings,
  CloudocReadRequest,
  CloudocReadResult,
  CloudocSaveSettingsInput,
  CloudocSearchRequest,
  CloudocSetupActionRequest,
  CloudocSetupActionResult,
  CloudocUpdateReport,
} from '../shared/protocol.js'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteMap {
    'cloudoc/probeProviders': (force?: boolean) => Promise<RemoteResult<CloudocProbeReport>>
    'cloudoc/listCloudocNodes': (request: CloudocListRequest) => Promise<RemoteResult<CloudocListResult>>
    'cloudoc/searchCloudocNodes': (request: CloudocSearchRequest) => Promise<RemoteResult<CloudocListResult>>
    'cloudoc/readCloudocContent': (request: CloudocReadRequest) => Promise<RemoteResult<CloudocReadResult>>
    'cloudoc/getCloudocSettings': () => Promise<RemoteResult<CloudocPublicSettings>>
    'cloudoc/saveCloudocSettings': (input: CloudocSaveSettingsInput) => Promise<RemoteResult<CloudocPublicSettings>>
    'cloudoc/clearCloudocCache': (provider?: CloudocProviderId) => Promise<RemoteResult<ClearCacheResult>>
    'cloudoc/setSessionCitations': (
      sessionId: string,
      citations: CloudocCitation[],
    ) => Promise<RemoteResult<{ count: number }>>
    'cloudoc/runCloudocSetupAction': (
      request: CloudocSetupActionRequest,
    ) => Promise<RemoteResult<CloudocSetupActionResult>>
    'cloudoc/checkCloudocUpdates': (force?: boolean) => Promise<RemoteResult<CloudocUpdateReport>>
  }

  interface TypertRemoteNamespaceMap {
    cloudoc: TypertRemoteNamespace<'cloudoc'>
  }
}

export interface CloudocApi {
  probeProviders(force?: boolean): Promise<CloudocProbeReport>
  listCloudocNodes(request: CloudocListRequest): Promise<CloudocListResult>
  searchCloudocNodes(request: CloudocSearchRequest): Promise<CloudocListResult>
  readCloudocContent(request: CloudocReadRequest): Promise<CloudocReadResult>
  getCloudocSettings(): Promise<CloudocPublicSettings>
  saveCloudocSettings(input: CloudocSaveSettingsInput): Promise<CloudocPublicSettings>
  clearCloudocCache(provider?: CloudocProviderId): Promise<ClearCacheResult>
  setSessionCitations(sessionId: string, citations: CloudocCitation[]): Promise<{ count: number }>
  runCloudocSetupAction(request: CloudocSetupActionRequest): Promise<CloudocSetupActionResult>
  checkCloudocUpdates(force?: boolean): Promise<CloudocUpdateReport>
}

function strictCodec(typeSymbol: string): TypertCodec {
  return {
    mode: 'strict',
    typeSymbol,
    create: () => ({ parse: (value: unknown) => value }),
    jsonSchema: { description: typeSymbol },
  }
}

const JSON_CODEC: TypertCodec = strictCodec('dsh-cloudoc#json')

function desc(
  method: string,
  params: Array<{ name: string; optional?: true }> = [],
): InvocationDescriptor {
  return {
    id: `@sysusicily/dsh-cloudoc#cloudoc/${method}`,
    service: 'cloudoc',
    namespace: 'cloudoc',
    method,
    invocation: { kind: 'direct' },
    parameters: params.map((p) => ({
      name: p.name,
      wire: p.name,
      source: 'json' as const,
      codec: JSON_CODEC,
      ...(p.optional ? { acceptsUndefined: true as const } : {}),
    })),
    result: JSON_CODEC,
  }
}

export const cloudocRemote: TypertRemoteContribution = {
  package: '@sysusicily/dsh-cloudoc',
  descriptors: [
    desc('probeProviders', [{ name: 'force', optional: true }]),
    desc('listCloudocNodes', [{ name: 'request' }]),
    desc('searchCloudocNodes', [{ name: 'request' }]),
    desc('readCloudocContent', [{ name: 'request' }]),
    desc('getCloudocSettings'),
    desc('saveCloudocSettings', [{ name: 'input' }]),
    desc('clearCloudocCache', [{ name: 'provider', optional: true }]),
    desc('setSessionCitations', [{ name: 'sessionId' }, { name: 'citations' }]),
    desc('runCloudocSetupAction', [{ name: 'request' }]),
    desc('checkCloudocUpdates', [{ name: 'force', optional: true }]),
  ],
}
