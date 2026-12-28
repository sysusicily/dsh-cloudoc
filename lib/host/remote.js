var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { formatCitationsPromptBlock, normalizeCitations, } from '../shared/protocol.js';
import { CloudocConfigStore, resolveProfileDirectory } from './config.js';
import { installCloudocCitationContext } from './context.js';
import { CloudocService } from './service.js';
import { createConfigureCloudocToolDefinition, createReadCloudocToolDefinition, registerCloudocTool, } from './tool.js';
/**
 * Host Typert Remote service (`remote.cloudoc`) for `@sysusicily/dsh-cloudoc`.
 */
let CloudocRemote = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _probeProviders_decorators;
    let _listCloudocNodes_decorators;
    let _searchCloudocNodes_decorators;
    let _readCloudocContent_decorators;
    let _getCloudocSettings_decorators;
    let _saveCloudocSettings_decorators;
    let _clearCloudocCache_decorators;
    let _setSessionCitations_decorators;
    let _runCloudocSetupAction_decorators;
    let _checkCloudocUpdates_decorators;
    return class CloudocRemote extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _probeProviders_decorators = [Remote];
            _listCloudocNodes_decorators = [Remote];
            _searchCloudocNodes_decorators = [Remote];
            _readCloudocContent_decorators = [Remote];
            _getCloudocSettings_decorators = [Remote];
            _saveCloudocSettings_decorators = [Remote];
            _clearCloudocCache_decorators = [Remote];
            _setSessionCitations_decorators = [Remote];
            _runCloudocSetupAction_decorators = [Remote];
            _checkCloudocUpdates_decorators = [Remote];
            __esDecorate(this, null, _probeProviders_decorators, { kind: "method", name: "probeProviders", static: false, private: false, access: { has: obj => "probeProviders" in obj, get: obj => obj.probeProviders }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listCloudocNodes_decorators, { kind: "method", name: "listCloudocNodes", static: false, private: false, access: { has: obj => "listCloudocNodes" in obj, get: obj => obj.listCloudocNodes }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _searchCloudocNodes_decorators, { kind: "method", name: "searchCloudocNodes", static: false, private: false, access: { has: obj => "searchCloudocNodes" in obj, get: obj => obj.searchCloudocNodes }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _readCloudocContent_decorators, { kind: "method", name: "readCloudocContent", static: false, private: false, access: { has: obj => "readCloudocContent" in obj, get: obj => obj.readCloudocContent }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _getCloudocSettings_decorators, { kind: "method", name: "getCloudocSettings", static: false, private: false, access: { has: obj => "getCloudocSettings" in obj, get: obj => obj.getCloudocSettings }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _saveCloudocSettings_decorators, { kind: "method", name: "saveCloudocSettings", static: false, private: false, access: { has: obj => "saveCloudocSettings" in obj, get: obj => obj.saveCloudocSettings }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _clearCloudocCache_decorators, { kind: "method", name: "clearCloudocCache", static: false, private: false, access: { has: obj => "clearCloudocCache" in obj, get: obj => obj.clearCloudocCache }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setSessionCitations_decorators, { kind: "method", name: "setSessionCitations", static: false, private: false, access: { has: obj => "setSessionCitations" in obj, get: obj => obj.setSessionCitations }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _runCloudocSetupAction_decorators, { kind: "method", name: "runCloudocSetupAction", static: false, private: false, access: { has: obj => "runCloudocSetupAction" in obj, get: obj => obj.runCloudocSetupAction }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _checkCloudocUpdates_decorators, { kind: "method", name: "checkCloudocUpdates", static: false, private: false, access: { has: obj => "checkCloudocUpdates" in obj, get: obj => obj.checkCloudocUpdates }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        configStore = __runInitializers(this, _instanceExtraInitializers);
        service;
        sessionCitations = new Map();
        cleanups = [];
        constructor(ctx, config) {
            super(ctx, 'cloudoc');
            const profileDir = config?.profileDir ?? resolveProfileDirectory(ctx);
            this.configStore = config?.configStore ?? new CloudocConfigStore({ profileDir });
            this.service =
                config?.service ??
                    new CloudocService({
                        configStore: this.configStore,
                        providers: config?.providers ?? [],
                    });
            const toolDefs = [
                createReadCloudocToolDefinition(this.service),
                createConfigureCloudocToolDefinition(this.service),
            ];
            const unregisterAll = (targetCtx) => {
                let registeredAny = false;
                for (const toolDef of toolDefs) {
                    const unreg = registerCloudocTool(targetCtx, toolDef);
                    if (unreg) {
                        registeredAny = true;
                        this.cleanups.push(unreg);
                    }
                }
                return registeredAny;
            };
            if (!unregisterAll(ctx) && typeof ctx.inject === 'function') {
                let registered = false;
                ctx.inject(['tools'], (toolsCtx) => {
                    if (registered)
                        return;
                    if (unregisterAll(toolsCtx)) {
                        registered = true;
                    }
                });
            }
            const unregisterPreStep = installCloudocCitationContext(ctx, {
                getSessionCitations: (sessionId) => this.getSessionCitations(sessionId),
                clearSessionCitations: (sessionId) => {
                    this.sessionCitations.delete(sessionId);
                },
            });
            if (unregisterPreStep) {
                this.cleanups.push(unregisterPreStep);
            }
            if (typeof ctx.on === 'function') {
                ;
                ctx.on('dispose', () => {
                    this.dispose();
                });
            }
            // Non-blocking background auto update check on startup (respects 24h persisted interval)
            if (this.configStore.getEffectiveConfig().autoCheckUpdates) {
                const timer = setTimeout(() => {
                    void this.service.checkUpdates(false).catch(() => { });
                }, 3_000);
                timer.unref?.();
                this.cleanups.push(() => clearTimeout(timer));
            }
        }
        getSessionCitations(sessionId) {
            return this.sessionCitations.get(sessionId) ?? [];
        }
        getSessionCitationsPromptBlock(sessionId) {
            return formatCitationsPromptBlock(this.getSessionCitations(sessionId));
        }
        dispose() {
            this.sessionCitations.clear();
            for (const fn of this.cleanups.splice(0)) {
                try {
                    fn();
                }
                catch {
                    // Ignore cleanup errors during dispose
                }
            }
        }
        async probeProviders(force) {
            return this.service.probeAll(Boolean(force));
        }
        async listCloudocNodes(request) {
            return this.service.listChildren(request);
        }
        async searchCloudocNodes(request) {
            return this.service.search(request);
        }
        async readCloudocContent(request) {
            return this.service.readContent(request);
        }
        async getCloudocSettings() {
            return this.service.getPublicSettings();
        }
        async saveCloudocSettings(input) {
            return this.service.saveSettings(input);
        }
        async clearCloudocCache(provider) {
            return this.service.clearCache(provider);
        }
        async setSessionCitations(sessionId, citations) {
            const clean = normalizeCitations(citations);
            if (clean.length === 0) {
                this.sessionCitations.delete(sessionId);
            }
            else {
                this.sessionCitations.set(sessionId, clean);
            }
            return { count: clean.length };
        }
        async runCloudocSetupAction(request) {
            return this.service.runSetupAction(request);
        }
        async checkCloudocUpdates(force) {
            return this.service.checkUpdates(Boolean(force));
        }
    };
})();
export { CloudocRemote };
//# sourceMappingURL=remote.js.map