function strictCodec(typeSymbol) {
    return {
        mode: 'strict',
        typeSymbol,
        create: () => ({ parse: (value) => value }),
        jsonSchema: { description: typeSymbol },
    };
}
const JSON_CODEC = strictCodec('dsh-cloudoc#json');
function desc(method, params = []) {
    return {
        id: `@sysusicily/dsh-cloudoc#cloudoc/${method}`,
        service: 'cloudoc',
        namespace: 'cloudoc',
        method,
        invocation: { kind: 'direct' },
        parameters: params.map((p) => ({
            name: p.name,
            wire: p.name,
            source: 'json',
            codec: JSON_CODEC,
            ...(p.optional ? { acceptsUndefined: true } : {}),
        })),
        result: JSON_CODEC,
    };
}
export const cloudocRemote = {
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
};
//# sourceMappingURL=remote.js.map