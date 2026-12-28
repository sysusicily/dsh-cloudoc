import { type ReactElement } from 'react';
import type { CloudocNode, CloudocNodeKind, CloudocProviderError, CloudocProviderFilter, CloudocView } from '../shared/protocol.js';
import { type Translator } from './i18n.js';
export interface BreadcrumbItem {
    id: string | null;
    title: string;
    driveId?: string;
}
export interface CloudocMentionPopoverProps {
    open: boolean;
    listboxId: string;
    items: CloudocNode[];
    loading: boolean;
    refreshing?: boolean;
    stale: boolean;
    cachedAt?: number;
    providerErrors: CloudocProviderError[];
    query: string;
    activePlatform: CloudocProviderFilter;
    activeView: CloudocView;
    activeKind: CloudocNodeKind | 'all';
    breadcrumbs: BreadcrumbItem[];
    activeIndex: number;
    onChangePlatform: (platform: CloudocProviderFilter) => void;
    onChangeView: (view: CloudocView) => void;
    onChangeKind: (kind: CloudocNodeKind | 'all') => void;
    onNavigateBreadcrumb: (index: number) => void;
    onHoverIndex: (index: number) => void;
    onSelectNode: (node: CloudocNode) => void;
    onRetry: () => void;
    onClose: () => void;
    onOpenSettings?: () => void;
    t?: Translator;
}
export declare function isDrillableContainer(node: Pick<CloudocNode, 'kind' | 'driveId'>): boolean;
export declare function getOptionElementId(listboxId: string, index: number): string;
export declare function CloudocMentionPopover(props: CloudocMentionPopoverProps): ReactElement | null;
//# sourceMappingURL=CloudocMentionPopover.d.ts.map