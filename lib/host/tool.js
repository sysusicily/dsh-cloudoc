import { ALL_PROVIDER_IDS, } from '../shared/protocol.js';
import { CloudocUpstreamError } from './provider.js';
function toLosslessJsonObject(value) {
    return JSON.parse(JSON.stringify(value));
}
function defaultOutputSpec(description) {
    return {
        schema: {
            type: 'object',
            description,
            additionalProperties: true,
        },
        render(_args, value) {
            return [
                {
                    type: 'text',
                    text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
                },
            ];
        },
    };
}
const REGISTRY_NAMES = ['tools', 'toolRegistry', 'agentTools'];
const CONFIGURE_ACTIONS = [
    'probe',
    'open_auth_page',
    'save_credentials',
    'install_cli',
    'login_cli',
    'logout_cli',
    'clear_config',
    'upgrade_cli',
    'test_connection',
];
export function validateReadCloudocArgs(args) {
    if (!args || typeof args !== 'object') {
        throw new Error('read_cloudoc requires an object with `provider` and `id`.');
    }
    const obj = args;
    if (typeof obj.provider !== 'string' || !ALL_PROVIDER_IDS.includes(obj.provider)) {
        throw new Error(`read_cloudoc requires \`provider\` to be one of: ${ALL_PROVIDER_IDS.join(', ')}.`);
    }
    if (typeof obj.id !== 'string' || obj.id.trim().length === 0) {
        throw new Error('read_cloudoc requires a non-empty string `id`.');
    }
    const offset = typeof obj.offset === 'number' && Number.isFinite(obj.offset) && obj.offset >= 0
        ? Math.floor(obj.offset)
        : undefined;
    const maxChars = typeof obj.maxChars === 'number' && Number.isFinite(obj.maxChars) && obj.maxChars > 0
        ? Math.round(obj.maxChars)
        : undefined;
    const url = typeof obj.url === 'string' && obj.url.trim().length > 0 ? obj.url.trim() : undefined;
    return {
        provider: obj.provider,
        id: obj.id.trim(),
        url,
        offset,
        maxChars,
    };
}
export function validateConfigureCloudocArgs(args) {
    if (!args || typeof args !== 'object') {
        throw new Error(`configure_cloudoc requires an object with \`action\` (${CONFIGURE_ACTIONS.join(', ')}).`);
    }
    const obj = args;
    if (typeof obj.action !== 'string' || !CONFIGURE_ACTIONS.includes(obj.action)) {
        throw new Error(`configure_cloudoc requires \`action\` to be one of: ${CONFIGURE_ACTIONS.join(', ')}.`);
    }
    const action = obj.action;
    let provider;
    if (obj.provider !== undefined) {
        if (typeof obj.provider !== 'string' || !ALL_PROVIDER_IDS.includes(obj.provider)) {
            throw new Error(`configure_cloudoc \`provider\` must be one of: ${ALL_PROVIDER_IDS.join(', ')}.`);
        }
        provider = obj.provider;
    }
    if (action !== 'probe' && !provider) {
        throw new Error(`configure_cloudoc action "${action}" requires \`provider\` (${ALL_PROVIDER_IDS.join(', ')}).`);
    }
    const trimOpt = (value) => typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
    return {
        action,
        provider,
        qqdocsToken: trimOpt(obj.qqdocsToken),
        feishuAppId: trimOpt(obj.feishuAppId),
        feishuAppSecret: trimOpt(obj.feishuAppSecret),
        feishuEnableWiki: typeof obj.feishuEnableWiki === 'boolean' ? obj.feishuEnableWiki : undefined,
        dingtalkProfile: typeof obj.dingtalkProfile === 'string' ? obj.dingtalkProfile.trim() : undefined,
        dingtalkEnableWiki: typeof obj.dingtalkEnableWiki === 'boolean' ? obj.dingtalkEnableWiki : undefined,
        force: typeof obj.force === 'boolean' ? obj.force : undefined,
    };
}
export function createReadCloudocToolDefinition(service) {
    return {
        name: 'read_cloudoc',
        description: 'Read the full Markdown or plain-text content of a cloud document referenced by the user via # cloud-doc mention (Tencent Docs `qqdocs`, WPS KDocs `wps`, Feishu Docs `feishu`, or DingTalk Docs `dingtalk`). Returns full untruncated content by default so the agent can process or chunk it as needed; optionally accepts `offset` and `maxChars` for explicit segmented reading.',
        parameters: {
            type: 'object',
            properties: {
                provider: {
                    type: 'string',
                    enum: [...ALL_PROVIDER_IDS],
                    description: 'Cloud document platform identifier.',
                },
                id: {
                    type: 'string',
                    description: 'Document node id / file token from the user citation.',
                },
                url: {
                    type: 'string',
                    description: 'Optional original document URL from the citation.',
                },
                offset: {
                    type: 'integer',
                    description: 'Optional 0-based character offset when reading a large document in segments.',
                },
                maxChars: {
                    type: 'integer',
                    description: 'Optional explicit chunk size in characters. Omit to return the complete document without truncation.',
                },
            },
            required: ['provider', 'id'],
            additionalProperties: false,
        },
        output: defaultOutputSpec('Personal cloud document content or structured error payload.'),
        async execute(args) {
            const parsed = validateReadCloudocArgs(args);
            try {
                const result = await service.readContent(parsed);
                return toLosslessJsonObject({
                    ok: true,
                    ...result,
                });
            }
            catch (error) {
                if (error instanceof CloudocUpstreamError) {
                    return toLosslessJsonObject({
                        ok: false,
                        error: {
                            provider: error.provider,
                            code: error.code,
                            message: error.code === 'unauthenticated' || error.code === 'unconfigured'
                                ? `${error.message} Please open the dsh-cloudoc settings panel to connect or refresh your account.`
                                : error.message,
                            actionUrl: error.actionUrl,
                        },
                    });
                }
                return toLosslessJsonObject({
                    ok: false,
                    error: {
                        provider: parsed.provider,
                        code: 'upstream_error',
                        message: error instanceof Error ? error.message : String(error),
                    },
                });
            }
        },
    };
}
export function createConfigureCloudocToolDefinition(service) {
    return {
        name: 'configure_cloudoc',
        description: 'Inspect, save local (0600) credentials/profile settings, install/upgrade/login official CLIs, and verify cloud document connectivity for dsh-cloudoc (Tencent Docs `qqdocs`, WPS KDocs `wps`, Feishu Docs `feishu`, DingTalk Docs `dingtalk` for existing enterprise users via `dws` CLI). Never returns raw secrets and never guides users to create a new DingTalk enterprise.',
        parameters: {
            type: 'object',
            properties: {
                action: {
                    type: 'string',
                    enum: [...CONFIGURE_ACTIONS],
                    description: 'Setup action: `probe` checks live connection status, `open_auth_page` pops open the official auth page in the user\'s real visible system browser (for qqdocs/feishu), `save_credentials` persists local 0600 settings/credentials, `install_cli` installs official CLI (WPS kdocs-cli / Feishu lark-cli / DingTalk dws), `login_cli` launches official CLI browser OAuth in the user\'s visible browser, `upgrade_cli` upgrades CLI, `test_connection` verifies live directory listing.',
                },
                provider: {
                    type: 'string',
                    enum: [...ALL_PROVIDER_IDS],
                    description: 'Target cloud document platform (optional only when action is `probe`).',
                },
                qqdocsToken: {
                    type: 'string',
                    description: 'Raw personal Tencent Docs MCP Token (without `Bearer ` prefix). Used with action=`save_credentials`, provider=`qqdocs`.',
                },
                feishuAppId: {
                    type: 'string',
                    description: 'Personal Feishu self-built app ID (`cli_xxxx`). Used with action=`save_credentials`, provider=`feishu`.',
                },
                feishuAppSecret: {
                    type: 'string',
                    description: 'Personal Feishu self-built app secret. Used with action=`save_credentials`, provider=`feishu`.',
                },
                feishuEnableWiki: {
                    type: 'boolean',
                    description: 'Optional toggle to also browse Feishu Wiki spaces (requires `wiki:wiki.readonly`).',
                },
                dingtalkProfile: {
                    type: 'string',
                    description: 'Optional DingTalk enterprise profile (`corpId:userId`, or empty string to follow dws default) forwarded per command without mutating global dws profile. Used with action=`save_credentials`, provider=`dingtalk`.',
                },
                dingtalkEnableWiki: {
                    type: 'boolean',
                    description: 'Optional toggle to include personal DingTalk Wiki space (`myWikiSpace`) in `my_docs` root.',
                },
                force: {
                    type: 'boolean',
                    description: 'Bypass cached probe results when action=`probe` (default true).',
                },
            },
            required: ['action'],
            additionalProperties: false,
        },
        output: defaultOutputSpec('Redacted cloudoc configuration status and setup verification result.'),
        async execute(args) {
            const parsed = validateConfigureCloudocArgs(args);
            if (parsed.action === 'probe') {
                const report = await service.probeAll(parsed.force ?? true);
                const providers = parsed.provider
                    ? report.providers.filter((item) => item.provider === parsed.provider)
                    : report.providers;
                return toLosslessJsonObject({
                    ok: true,
                    action: 'probe',
                    providers,
                    settings: service.getPublicSettings(),
                });
            }
            const provider = parsed.provider;
            if (parsed.action === 'save_credentials') {
                if (provider === 'wps') {
                    return toLosslessJsonObject({
                        ok: false,
                        action: 'save_credentials',
                        provider,
                        message: 'WPS personal edition uses official `kdocs-cli` with OS Keychain storage and does not store manual tokens. Run action="login_cli" with provider="wps" after installing `kdocs-cli`.',
                        settings: service.getPublicSettings(),
                    });
                }
                if (provider === 'qqdocs') {
                    if (!parsed.qqdocsToken) {
                        throw new Error('configure_cloudoc save_credentials for `qqdocs` requires a non-empty `qqdocsToken`.');
                    }
                    const sanitizedToken = parsed.qqdocsToken.replace(/^Bearer\s+/i, '').trim();
                    const settings = service.saveSettings({ qqdocs: { token: sanitizedToken } });
                    const verification = await service.runSetupAction({ provider: 'qqdocs', action: 'test_connection' });
                    return toLosslessJsonObject({
                        ok: verification.ok,
                        action: 'save_credentials',
                        provider: 'qqdocs',
                        message: verification.message,
                        status: verification.status,
                        sampleCount: verification.sampleCount,
                        sampleTitles: verification.sampleTitles,
                        settings,
                    });
                }
                if (provider === 'dingtalk') {
                    if (parsed.dingtalkProfile === undefined && parsed.dingtalkEnableWiki === undefined) {
                        throw new Error('configure_cloudoc save_credentials for `dingtalk` requires `dingtalkProfile` or `dingtalkEnableWiki`.');
                    }
                    const settings = service.saveSettings({
                        dingtalk: {
                            ...(parsed.dingtalkProfile !== undefined ? { profile: parsed.dingtalkProfile } : {}),
                            ...(parsed.dingtalkEnableWiki !== undefined ? { enableWiki: parsed.dingtalkEnableWiki } : {}),
                        },
                    });
                    const report = await service.probeAll(true);
                    const status = report.providers.find((item) => item.provider === 'dingtalk');
                    return toLosslessJsonObject({
                        ok: true,
                        action: 'save_credentials',
                        provider: 'dingtalk',
                        message: settings.dingtalk.profile
                            ? `已切换钉钉企业 Profile 为 ${settings.dingtalk.profile}（仅对本插件生效，不影响终端默认 dws Profile）。`
                            : '已更新钉钉配置（跟随当前终端默认 dws 企业 Profile）。',
                        status,
                        settings,
                    });
                }
                // feishu
                if (!parsed.feishuAppId && !parsed.feishuAppSecret && parsed.feishuEnableWiki === undefined) {
                    throw new Error('configure_cloudoc save_credentials for `feishu` requires `feishuAppId`, `feishuAppSecret`, or `feishuEnableWiki`.');
                }
                const settings = service.saveSettings({
                    feishu: {
                        ...(parsed.feishuAppId ? { appId: parsed.feishuAppId } : {}),
                        ...(parsed.feishuAppSecret ? { appSecret: parsed.feishuAppSecret } : {}),
                        ...(parsed.feishuEnableWiki !== undefined ? { enableWiki: parsed.feishuEnableWiki } : {}),
                    },
                });
                const report = await service.probeAll(true);
                const status = report.providers.find((item) => item.provider === 'feishu');
                return toLosslessJsonObject({
                    ok: true,
                    action: 'save_credentials',
                    provider: 'feishu',
                    message: '飞书 App 凭证已安全保存至本地 0600 配置文件。接下来请确认已安装 lark-cli 并执行 login_cli 完成个人 OAuth 授权。',
                    status,
                    settings,
                });
            }
            const setupResult = await service.runSetupAction({
                provider,
                action: parsed.action,
            });
            return toLosslessJsonObject({
                ...setupResult,
                settings: service.getPublicSettings(),
            });
        },
    };
}
export function registerCloudocTool(ctx, tool) {
    if (!ctx || typeof ctx !== 'object')
        return undefined;
    const getter = ctx;
    const record = ctx;
    for (const name of REGISTRY_NAMES) {
        let candidate;
        try {
            candidate = (typeof getter.get === 'function' ? getter.get(name, false) : record[name]);
        }
        catch {
            candidate = undefined;
        }
        if (candidate && typeof candidate.register === 'function') {
            const disposable = candidate.register(tool);
            if (typeof disposable === 'function') {
                return disposable;
            }
            if (disposable && typeof disposable.dispose === 'function') {
                return () => disposable.dispose();
            }
            return () => { };
        }
    }
    return undefined;
}
//# sourceMappingURL=tool.js.map