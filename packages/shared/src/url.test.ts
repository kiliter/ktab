import { describe, expect, it } from 'vitest';
import {
  ACCENT_COLOR_PALETTE,
  GROUP_ACCENT_PALETTE,
  PROJECT_ENV_TONES,
  decodeHtmlEntities,
  deriveFallbackLetters,
  formatShortHost,
  inferEnvTone,
  normalizeHttpUrl,
} from './url.js';

describe('constants', () => {
  it('exports non-empty accent palettes and all 6 project env tones', () => {
    expect(ACCENT_COLOR_PALETTE).toHaveLength(10);
    expect(GROUP_ACCENT_PALETTE).toHaveLength(8);
    expect(PROJECT_ENV_TONES).toEqual([
      'cyan',
      'indigo',
      'amber',
      'violet',
      'emerald',
      'slate',
    ]);
  });
});

describe('normalizeHttpUrl', () => {
  it('prepends https:// when scheme is missing and normalizes scheme casing', () => {
    expect(normalizeHttpUrl('')).toBe('');
    expect(normalizeHttpUrl('   ')).toBe('');
    expect(normalizeHttpUrl('github.com/ktab')).toBe('https://github.com/ktab');
    expect(normalizeHttpUrl('  //cdn.example.com/a.png ')).toBe('https://cdn.example.com/a.png');
    expect(normalizeHttpUrl('HTTP://192.168.1.10:5000/Admin')).toBe(
      'http://192.168.1.10:5000/Admin'
    );
    expect(normalizeHttpUrl('https://tab.example.com/')).toBe('https://tab.example.com/');
  });
});

describe('formatShortHost', () => {
  it('extracts host (with non-default port) and non-root pathname', () => {
    expect(formatShortHost('https://github.com/')).toBe('github.com');
    expect(formatShortHost('https://github.com')).toBe('github.com');
    expect(formatShortHost('https://github.com:443/')).toBe('github.com');
    expect(formatShortHost('http://example.com:80/docs?q=1#top')).toBe('example.com/docs');
    expect(formatShortHost('http://192.168.1.10:5000/webman/index.cgi?foo=bar')).toBe(
      '192.168.1.10:5000/webman/index.cgi'
    );
    expect(formatShortHost('http://[::1]:8090/api/health')).toBe('[::1]:8090/api/health');
    expect(formatShortHost('https://user:pass@nas.local:8443/')).toBe('nas.local:8443');
  });

  it('returns trimmed input when URL is empty or non-HTTP', () => {
    expect(formatShortHost('')).toBe('');
    expect(formatShortHost('  chrome://extensions  ')).toBe('chrome://extensions');
  });
});

describe('deriveFallbackLetters', () => {
  it('derives 1-2 uppercase characters from title first, then URL host, then KT fallback', () => {
    expect(deriveFallbackLetters('GitHub', 'https://github.com')).toBe('GI');
    expect(deriveFallbackLetters('群晖 NAS', 'http://192.168.1.10:5000')).toBe('群晖');
    expect(deriveFallbackLetters('[Prod] Grafana', 'https://grafana.local')).toBe('PR');
    expect(deriveFallbackLetters('X', 'https://x.com')).toBe('X');
    expect(deriveFallbackLetters('   ', 'https://www.notion.so/workspace')).toBe('NO');
    expect(deriveFallbackLetters('---', 'http://192.168.1.10:5000')).toBe('19');
    expect(deriveFallbackLetters('', '')).toBe('KT');
  });
});

describe('inferEnvTone', () => {
  it('maps environment labels consistently across Web, Extension, and Server Agent API', () => {
    expect(inferEnvTone('生产')).toBe('emerald');
    expect(inferEnvTone('线上正式 (Prod)')).toBe('emerald');
    expect(inferEnvTone('公网主站')).toBe('emerald');
    expect(inferEnvTone('LIVE')).toBe('emerald');

    expect(inferEnvTone('灰度')).toBe('amber');
    expect(inferEnvTone('预发 Staging')).toBe('amber');
    expect(inferEnvTone('准生产 pre')).toBe('amber');

    expect(inferEnvTone('测试')).toBe('violet');
    expect(inferEnvTone('UAT 验收')).toBe('violet');
    expect(inferEnvTone('QA 联调')).toBe('violet');

    expect(inferEnvTone('开发')).toBe('indigo');
    expect(inferEnvTone('Dev 环境')).toBe('indigo');

    expect(inferEnvTone('本地')).toBe('cyan');
    expect(inferEnvTone('内网 LAN')).toBe('cyan');
    expect(inferEnvTone('局域网直连')).toBe('cyan');

    expect(inferEnvTone('灾备归档')).toBe('slate');
    expect(inferEnvTone('')).toBe('slate');
  });
});

describe('decodeHtmlEntities', () => {
  it('decodes named, decimal, and hex HTML entities in a single pass and collapses whitespace', () => {
    expect(decodeHtmlEntities('')).toBe('');
    expect(decodeHtmlEntities('  Tom &amp; Jerry &lt;3&gt; &quot;Hi&quot; &#39;ok&#39;  ')).toBe(
      'Tom & Jerry <3> "Hi" \'ok\''
    );
    expect(decodeHtmlEntities('A&nbsp;&mdash;&nbsp;B&#x27;s &#65;')).toBe("A — B's A");
    // Must not double-unescape `&amp;lt;` into `<`
    expect(decodeHtmlEntities('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
    // Unknown entities stay intact
    expect(decodeHtmlEntities('Keep &unknownentity; intact')).toBe('Keep &unknownentity; intact');
  });
});
