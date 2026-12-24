import type { BridgeOpenTabItem } from '@ktab/shared';

export interface RuntimeFetchFaviconReq {
  kind: 'EXT_FETCH_FAVICON';
  url: string;
  size?: number;
  fallbackFavIconUrl?: string;
  allowIntranetFetch?: boolean;
}

export interface RuntimeFetchFaviconRes {
  ok: boolean;
  dataUrl?: string;
  title?: string;
  source?: 'chrome-favicon' | 'intranet-fetch';
  error?: string;
}

export interface RuntimeCaptureTabReq {
  kind: 'EXT_CAPTURE_ACTIVE_TAB';
}

export interface RuntimeCaptureTabRes {
  ok: boolean;
  title?: string;
  url?: string;
  faviconDataUrl?: string;
  error?: string;
}

export interface RuntimeListTabsReq {
  kind: 'EXT_LIST_OPEN_TABS';
  excludeOrigin?: string;
}

export interface RuntimeListTabsRes {
  ok: boolean;
  tabs?: BridgeOpenTabItem[];
  error?: string;
}

export interface RuntimeOpenUrlReq {
  kind: 'EXT_OPEN_URL';
  url: string;
  active?: boolean;
}

export interface RuntimeOpenUrlRes {
  ok: boolean;
  error?: string;
}

type ExtensionRuntimeRequest =
  | RuntimeFetchFaviconReq
  | RuntimeCaptureTabReq
  | RuntimeListTabsReq
  | RuntimeOpenUrlReq;

export function isExtensionRuntimeRequest(value: unknown): value is ExtensionRuntimeRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  switch (rec.kind) {
    case 'EXT_FETCH_FAVICON':
    case 'EXT_OPEN_URL':
      return typeof rec.url === 'string';
    case 'EXT_CAPTURE_ACTIVE_TAB':
    case 'EXT_LIST_OPEN_TABS':
      return true;
    default:
      return false;
  }
}
