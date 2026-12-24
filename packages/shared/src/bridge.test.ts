import { describe, expect, it } from 'vitest';
import {
  BRIDGE_MESSAGE_TYPES,
  KTAB_BRIDGE_CHANNEL,
  createBridgeMessage,
  extractOrigin,
  isKtabBridgeMessage,
  isKtabExtToWebMessage,
  isKtabWebToExtMessage,
  isOriginAllowed,
} from './bridge.js';

describe('bridge protocol helpers', () => {
  it('validates Web -> Ext messages and attaches channel via createBridgeMessage', () => {
    const authMsg = createBridgeMessage({
      type: BRIDGE_MESSAGE_TYPES.AUTH_SYNC,
      payload: {
        serverUrl: 'https://tab.example.com',
        token: 'jwt-token',
        userId: 'usr000000000001',
        groups: [{ id: 'grp000000000001', name: '常用', accent: '#f59e0b', sortOrder: 1000 }],
      },
    });

    expect(authMsg.channel).toBe(KTAB_BRIDGE_CHANNEL);
    expect(isKtabBridgeMessage(authMsg)).toBe(true);
    expect(isKtabWebToExtMessage(authMsg)).toBe(true);
    expect(isKtabExtToWebMessage(authMsg)).toBe(false);

    const readyMsg = { type: 'KTAB_READY' };
    expect(isKtabWebToExtMessage(readyMsg)).toBe(true);
  });

  it('validates Ext -> Web response messages and rejects foreign messages', () => {
    const faviconRes = createBridgeMessage({
      type: BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_RES,
      payload: {
        requestId: 'req-1',
        url: 'https://github.com',
        ok: true,
        dataUrl: 'data:image/webp;base64,AAAA',
        source: 'chrome-favicon',
      },
    });

    expect(isKtabBridgeMessage(faviconRes)).toBe(true);
    expect(isKtabExtToWebMessage(faviconRes)).toBe(true);
    expect(isKtabWebToExtMessage(faviconRes)).toBe(false);

    const listTabsReq = createBridgeMessage({
      type: BRIDGE_MESSAGE_TYPES.LIST_TABS_REQ,
      payload: { requestId: 'tabs-1' },
    });
    expect(isKtabWebToExtMessage(listTabsReq)).toBe(true);
    expect(isKtabExtToWebMessage(listTabsReq)).toBe(false);

    const listTabsRes = createBridgeMessage({
      type: BRIDGE_MESSAGE_TYPES.LIST_TABS_RES,
      payload: {
        requestId: 'tabs-1',
        ok: true,
        tabs: [
          {
            id: 42,
            title: 'GitHub',
            url: 'https://github.com',
            active: false,
          },
        ],
      },
    });
    expect(isKtabExtToWebMessage(listTabsRes)).toBe(true);
    expect(isKtabWebToExtMessage(listTabsRes)).toBe(false);

    expect(isKtabBridgeMessage(null)).toBe(false);
    expect(isKtabBridgeMessage({ type: 'UNKNOWN_EVENT' })).toBe(false);
    expect(isKtabBridgeMessage({ channel: 'other', type: 'KTAB_READY' })).toBe(false);

    // Payload object validation guards
    expect(isKtabBridgeMessage({ type: 'KTAB_READY', payload: { readyAtMs: 1 } })).toBe(true);
    expect(isKtabBridgeMessage({ type: 'KTAB_READY', payload: null })).toBe(false);
    expect(isKtabBridgeMessage({ type: 'KTAB_READY', payload: 'bad' })).toBe(false);
    expect(isKtabBridgeMessage({ type: 'KTAB_READY', payload: [] })).toBe(false);
    expect(isKtabBridgeMessage({ type: 'KTAB_AUTH_SYNC' })).toBe(false);
    expect(isKtabBridgeMessage({ type: 'KTAB_THEME_SYNC', payload: null })).toBe(false);
    expect(isKtabBridgeMessage({ type: 'KTAB_OPEN_URL', payload: 'https://a.com' })).toBe(false);
    expect(isKtabBridgeMessage({ type: 'KTAB_LIST_TABS_RES', payload: [] })).toBe(false);
  });

  it('normalizes and validates origins strictly without DOM APIs', () => {
    expect(extractOrigin('https://TAB.Example.com:443/path?a=1#hash')).toBe(
      'https://tab.example.com'
    );
    expect(extractOrigin('http://localhost:5174/index.html')).toBe('http://localhost:5174');
    expect(extractOrigin('http://example.com:80/')).toBe('http://example.com');
    expect(extractOrigin('chrome-extension://abcdefghijklmnop/newtab.html')).toBe(
      'chrome-extension://abcdefghijklmnop'
    );
    expect(extractOrigin('javascript:alert(1)')).toBeNull();

    expect(isOriginAllowed('https://tab.example.com', 'https://tab.example.com:443/app')).toBe(
      true
    );
    expect(isOriginAllowed('https://evil.example.com', 'https://tab.example.com')).toBe(false);
    expect(isOriginAllowed('http://tab.example.com', 'https://tab.example.com')).toBe(false);
  });
});
