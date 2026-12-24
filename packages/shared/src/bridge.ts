import type { DominantTone } from './schema.js';

export const KTAB_BRIDGE_CHANNEL = 'ktab-bridge' as const;

export const BRIDGE_MESSAGE_TYPES = {
  READY: 'KTAB_READY',
  AUTH_SYNC: 'KTAB_AUTH_SYNC',
  THEME_SYNC: 'KTAB_THEME_SYNC',
  FETCH_FAVICON_REQ: 'KTAB_FETCH_FAVICON_REQ',
  FETCH_FAVICON_RES: 'KTAB_FETCH_FAVICON_RES',
  CAPTURE_TAB_REQ: 'KTAB_CAPTURE_TAB_REQ',
  CAPTURE_TAB_RES: 'KTAB_CAPTURE_TAB_RES',
  LIST_TABS_REQ: 'KTAB_LIST_TABS_REQ',
  LIST_TABS_RES: 'KTAB_LIST_TABS_RES',
  OPEN_URL: 'KTAB_OPEN_URL',
} as const;

export type BridgeMessageType =
  (typeof BRIDGE_MESSAGE_TYPES)[keyof typeof BRIDGE_MESSAGE_TYPES];

export interface BridgeGroupSummary {
  id: string;
  name: string;
  accent: string;
  sortOrder?: number;
}

export interface KtabReadyPayload {
  version?: string;
  readyAtMs?: number;
}

export interface KtabAuthSyncPayload {
  serverUrl: string;
  /** 退出登录时传 null */
  token: string | null;
  /** 退出登录时传 null */
  userId: string | null;
  email?: string;
  displayName?: string;
  /** 同步给扩展 Popup 与右键菜单使用的当前分组列表 */
  groups?: BridgeGroupSummary[];
}

export interface KtabThemeSyncPayload {
  /** 0ms 防白屏纯色底 */
  bgColor: string;
  /** 64px 极小模糊 WebP 缩略图 DataURL，用于新标签页瞬时背景渲染 */
  blurThumbDataUrl?: string | null;
  dominantTone?: DominantTone;
  wallpaperUrl?: string | null;
}

export interface KtabFetchFaviconReqPayload {
  requestId: string;
  url: string;
  size?: number;
  /** 可选已知标签页 favIconUrl（支持 data:image/... 或 http(s)://...） */
  fallbackFavIconUrl?: string;
  /** 是否允许在已授予 optional_host_permissions 时携带凭证抓取内网标题与图标 */
  allowIntranetFetch?: boolean;
}

export interface KtabFetchFaviconResPayload {
  requestId: string;
  url: string;
  ok: boolean;
  /** 压缩后的 WebP / PNG DataURL */
  dataUrl?: string;
  /** 可选抓取到的网页标题（内网 SSO 场景） */
  title?: string;
  source?: 'chrome-favicon' | 'intranet-fetch';
  error?: string;
}

export interface KtabCaptureTabReqPayload {
  requestId: string;
}

export interface KtabCaptureTabResPayload {
  requestId: string;
  ok: boolean;
  title?: string;
  url?: string;
  faviconDataUrl?: string;
  error?: string;
}

export interface BridgeOpenTabItem {
  id: number;
  title: string;
  url: string;
  favIconUrl?: string;
  active: boolean;
  pinned?: boolean;
}

export interface KtabListTabsReqPayload {
  requestId: string;
}

export interface KtabListTabsResPayload {
  requestId: string;
  ok: boolean;
  tabs?: BridgeOpenTabItem[];
  error?: string;
}

export interface KtabOpenUrlPayload {
  url: string;
  openInNewTab?: boolean;
  active?: boolean;
}

interface BridgeEnvelopeBase<TType extends BridgeMessageType, TPayload> {
  channel?: typeof KTAB_BRIDGE_CHANNEL;
  type: TType;
  payload: TPayload;
}

export type KtabReadyMessage = {
  channel?: typeof KTAB_BRIDGE_CHANNEL;
  type: typeof BRIDGE_MESSAGE_TYPES.READY;
  payload?: KtabReadyPayload;
};

export type KtabAuthSyncMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.AUTH_SYNC,
  KtabAuthSyncPayload
>;

export type KtabThemeSyncMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.THEME_SYNC,
  KtabThemeSyncPayload
>;

export type KtabFetchFaviconReqMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_REQ,
  KtabFetchFaviconReqPayload
>;

export type KtabFetchFaviconResMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_RES,
  KtabFetchFaviconResPayload
>;

export type KtabCaptureTabReqMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_REQ,
  KtabCaptureTabReqPayload
>;

export type KtabCaptureTabResMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_RES,
  KtabCaptureTabResPayload
>;

export type KtabListTabsReqMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.LIST_TABS_REQ,
  KtabListTabsReqPayload
>;

export type KtabListTabsResMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.LIST_TABS_RES,
  KtabListTabsResPayload
>;

export type KtabOpenUrlMessage = BridgeEnvelopeBase<
  typeof BRIDGE_MESSAGE_TYPES.OPEN_URL,
  KtabOpenUrlPayload
>;

/** Web PWA (iframe) -> Chrome Extension (parent) 消息联合类型 */
export type KtabWebToExtMessage =
  | KtabReadyMessage
  | KtabAuthSyncMessage
  | KtabThemeSyncMessage
  | KtabFetchFaviconReqMessage
  | KtabCaptureTabReqMessage
  | KtabListTabsReqMessage
  | KtabOpenUrlMessage;

/** Chrome Extension (parent) -> Web PWA (iframe) 消息联合类型 */
export type KtabExtToWebMessage =
  | KtabFetchFaviconResMessage
  | KtabCaptureTabResMessage
  | KtabListTabsResMessage;

/** Extension <-> Web 双向 postMessage 协议全集 */
export type KtabBridgeMessage = KtabWebToExtMessage | KtabExtToWebMessage;

const WEB_TO_EXT_TYPE_SET: ReadonlySet<string> = new Set([
  BRIDGE_MESSAGE_TYPES.READY,
  BRIDGE_MESSAGE_TYPES.AUTH_SYNC,
  BRIDGE_MESSAGE_TYPES.THEME_SYNC,
  BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_REQ,
  BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_REQ,
  BRIDGE_MESSAGE_TYPES.LIST_TABS_REQ,
  BRIDGE_MESSAGE_TYPES.OPEN_URL,
]);

const EXT_TO_WEB_TYPE_SET: ReadonlySet<string> = new Set([
  BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_RES,
  BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_RES,
  BRIDGE_MESSAGE_TYPES.LIST_TABS_RES,
]);

const ALL_BRIDGE_TYPE_SET: ReadonlySet<string> = new Set([
  ...WEB_TO_EXT_TYPE_SET,
  ...EXT_TO_WEB_TYPE_SET,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isKtabBridgeMessage(data: unknown): data is KtabBridgeMessage {
  if (!isRecord(data) || typeof data.type !== 'string') {
    return false;
  }
  if (data.channel !== undefined && data.channel !== KTAB_BRIDGE_CHANNEL) {
    return false;
  }
  if (!ALL_BRIDGE_TYPE_SET.has(data.type)) {
    return false;
  }
  if (data.type === BRIDGE_MESSAGE_TYPES.READY) {
    return data.payload === undefined || isRecord(data.payload);
  }
  return isRecord(data.payload);
}

export function isKtabWebToExtMessage(data: unknown): data is KtabWebToExtMessage {
  return isKtabBridgeMessage(data) && WEB_TO_EXT_TYPE_SET.has(data.type);
}

export function isKtabExtToWebMessage(data: unknown): data is KtabExtToWebMessage {
  return isKtabBridgeMessage(data) && EXT_TO_WEB_TYPE_SET.has(data.type);
}

/**
 * 构造携带 `channel: 'ktab-bridge'` 的标准桥接消息
 */
export function createBridgeMessage<TMessage extends KtabBridgeMessage>(
  message: Omit<TMessage, 'channel'>
): TMessage & { channel: typeof KTAB_BRIDGE_CHANNEL } {
  return {
    ...message,
    channel: KTAB_BRIDGE_CHANNEL,
  } as TMessage & { channel: typeof KTAB_BRIDGE_CHANNEL };
}

/**
 * 纯 ES2022 提取标准 origin (`scheme://host[:port]`)，零 DOM/Node 依赖
 * 自动归一化默认端口（http:80 / https:443）与大小写
 */
export function extractOrigin(url: string): string | null {
  const trimmed = url.trim();
  const match = /^(https?|chrome-extension):\/\/([^/?#]+)/i.exec(trimmed);
  if (!match) {
    return null;
  }
  const scheme = match[1]!.toLowerCase();
  const authority = match[2]!.toLowerCase();
  if (!authority) {
    return null;
  }

  // 去除默认端口
  if (scheme === 'http' && authority.endsWith(':80')) {
    return `${scheme}://${authority.slice(0, -3)}`;
  }
  if (scheme === 'https' && authority.endsWith(':443')) {
    return `${scheme}://${authority.slice(0, -4)}`;
  }
  return `${scheme}://${authority}`;
}

/**
 * 严格校验 `MessageEvent.origin` 是否与预期的 Web 应用地址或扩展地址同源
 */
export function isOriginAllowed(origin: string, expectedUrl: string): boolean {
  const normalizedOrigin = extractOrigin(origin);
  const normalizedExpected = extractOrigin(expectedUrl);
  if (!normalizedOrigin || !normalizedExpected) {
    return false;
  }
  return normalizedOrigin === normalizedExpected;
}
