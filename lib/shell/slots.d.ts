/**
 * Structural slot declarations for `@sysusicily/dsh-cloudoc`.
 */
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        'dsh-cloudoc': keyof typeof import('./locales.js').zh;
    }
    interface SlotMap {
        'sidebar.panellist': {
            kind: 'list';
            scope: 'root';
            owner: {
                size: number;
                active: boolean;
            };
        };
        'main': {
            kind: 'keyed';
            scope: 'root';
        };
        'conversation.input.overlay': {
            kind: 'list';
            scope: 'session';
            owner: {
                sessionId?: string;
            };
        };
    }
}
export {};
//# sourceMappingURL=slots.d.ts.map