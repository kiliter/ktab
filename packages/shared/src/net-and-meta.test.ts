import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  base64UrlToBytes,
  bytesToBase64,
  bytesToBase64Url,
  parseBase64DataUrl,
} from './encoding.js';
import { extractHtmlMeta, extractManifestIconCandidates } from './html-meta.js';
import {
  isPrivateOrIntranetUrl,
  parseHttpUrl,
  resolveRelativeHttpUrl,
  validateSafePublicUrl,
} from './net.js';
import {
  PB_FIELD_LIMITS,
  clampText,
  deriveDeterministicBadge,
  deriveTitleFromUrl,
  isHttpUrl,
  normalizeBaseUrl,
  normalizeHttpUrl,
} from './url.js';

describe('hardened url helpers', () => {
  it('blocks non-http schemes in normalizeHttpUrl while keeping domain:port shorthand working', () => {
    expect(normalizeHttpUrl('javascript:alert(1)')).toBe('');
    expect(normalizeHttpUrl('JAVASCRIPT:void(0)')).toBe('');
    expect(normalizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(normalizeHttpUrl('file:///etc/passwd')).toBe('');
    expect(normalizeHttpUrl('vbscript:msgbox(1)')).toBe('');

    // Valid host:port without scheme prepends https:// instead of being falsely rejected as a scheme
    expect(normalizeHttpUrl('localhost:5178/dashboard')).toBe('https://localhost:5178/dashboard');
    expect(normalizeHttpUrl('192.168.1.10:8080')).toBe('https://192.168.1.10:8080');
    expect(normalizeHttpUrl('http://192.168.1.10:8080')).toBe('http://192.168.1.10:8080');
    expect(normalizeHttpUrl('github.com:443/ktab')).toBe('https://github.com:443/ktab');
  });

  it('normalizes base URLs, derives deterministic badges, and clamps PB fields', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    expect(isHttpUrl('javascript:1')).toBe(false);
    expect(normalizeBaseUrl('http://localhost:5178///')).toBe('http://localhost:5178');
    expect(normalizeBaseUrl('ftp://files.local')).toBeNull();

    expect(deriveTitleFromUrl('https://www.cloudflare.com/products')).toBe('Cloudflare');
    const badge = deriveDeterministicBadge('https://grafana.example.com');
    expect(badge.letters).toBe('GR');
    expect(badge.accentColor).toMatch(/^#[0-9A-Fa-f]{6}$/);

    expect(clampText('abcdef', 4)).toBe('abcd');
    expect(PB_FIELD_LIMITS.title).toBe(200);
  });
});

describe('encoding helpers', () => {
  it('round-trips arbitrary byte sequences through Base64 and Base64URL and parses DataURLs', () => {
    const raw = new Uint8Array([0, 1, 2, 62, 63, 127, 128, 254, 255]);
    const b64 = bytesToBase64(raw);
    expect(Array.from(base64ToBytes(b64))).toEqual(Array.from(raw));

    const b64u = bytesToBase64Url(raw);
    expect(b64u).not.toMatch(/[+/=]/);
    expect(Array.from(base64UrlToBytes(b64u))).toEqual(Array.from(raw));

    const parsed = parseBase64DataUrl(`data:image/webp;base64,${b64}`);
    expect(parsed?.mime).toBe('image/webp');
    expect(Array.from(parsed?.bytes ?? [])).toEqual(Array.from(raw));
    expect(parseBase64DataUrl('https://example.com/a.png')).toBeNull();
  });
});

describe('network & SSRF guards', () => {
  it('parses HTTP URLs and blocks loopback, LAN, Tailscale, single-label, and shorthand IPv6 addresses', () => {
    expect(parseHttpUrl('https://sub.example.com:8443/a?b=1#c')).toEqual({
      href: 'https://sub.example.com:8443/a?b=1',
      protocol: 'https:',
      hostname: 'sub.example.com',
      port: '8443',
      pathname: '/a',
      search: '?b=1',
      origin: 'https://sub.example.com:8443',
    });

    const blockedUrls = [
      'http://localhost:5178',
      'http://127.0.0.1:8090',
      'http://192.168.1.10:5000',
      'http://10.0.0.8',
      'http://172.20.0.2',
      'http://100.88.1.5:8080', // Tailscale CGNAT
      'http://169.254.169.254/latest/meta-data/',
      'http://nas:5000',
      'http://pve.lan:8006',
      'http://[::1]:8090',
      'http://[fd0::1]/', // shorthand ULA
      'http://[fe8::1]/', // shorthand link-local
      'http://[::ffff:127.0.0.1]/',
      'http://[0:0:0:0:0:ffff:7f00:1]/',
      'http://2130706433/',
      'http://0x7f000001/',
    ];
    for (const url of blockedUrls) {
      expect(validateSafePublicUrl(url).ok, `Expected block for ${url}`).toBe(false);
      expect(isPrivateOrIntranetUrl(url), `Expected private classification for ${url}`).toBe(true);
    }

    const validCheck = validateSafePublicUrl('https://github.com/pocketbase/pocketbase');
    expect(validCheck.ok).toBe(true);
    expect(isPrivateOrIntranetUrl('https://github.com/pocketbase/pocketbase')).toBe(false);
  });

  it('resolves relative icon hrefs against base URLs and ignores non-http schemes', () => {
    const base = parseHttpUrl('https://example.com/docs/a.html')!;
    expect(resolveRelativeHttpUrl(base, '/apple-touch-icon.png')).toBe(
      'https://example.com/apple-touch-icon.png'
    );
    expect(resolveRelativeHttpUrl(base, '//cdn.example.com/i.svg')).toBe(
      'https://cdn.example.com/i.svg'
    );
    expect(resolveRelativeHttpUrl(base, 'assets/icon.png')).toBe(
      'https://example.com/docs/assets/icon.png'
    );
    expect(resolveRelativeHttpUrl(base, 'data:image/png;base64,AAA=')).toBe('');
  });
});

describe('HTML head metadata & favicon extractor', () => {
  it('extracts title/og:title and highest-priority icon regardless of attribute order and stops at </head>', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta content="OpenGraph Product Title &amp; Docs" property="og:title" />
          <title>Short &amp; Clean Title</title>
          <link href="/favicon-16.png" sizes="16x16" rel="icon" />
          <link href="assets/logo.svg" type="image/svg+xml" rel="shortcut icon" />
          <link href="/apple-touch-icon.png" rel="apple-touch-icon" sizes="180x180" />
        </head>
        <body>
          <title>Ignored Body Title</title>
          <link rel="icon" href="/ignored-body-icon.svg" type="image/svg+xml" />
        </body>
      </html>
    `;
    const meta = extractHtmlMeta(html, 'https://docs.example.com/guide/intro.html');
    expect(meta.title).toBe('Short & Clean Title');
    // SVG icon (10+95+50=155) beats apple-touch-icon 180 (10+80+35+15=140) and 16x16 png (10+50+15=75)
    expect(meta.iconUrl).toBe('https://docs.example.com/guide/assets/logo.svg');

    // Fallback to og:title when <title> is absent, and stop before <body>
    const ogOnly = `
      <html>
        <head><meta content="Only OG" property="og:title" /></head>
        <body><title>Body Fake Title</title><link rel="icon" href="/body.svg" /></body>
      </html>
    `;
    const meta2 = extractHtmlMeta(ogOnly, 'https://docs.example.com/');
    expect(meta2.title).toBe('Only OG');
    expect(meta2.iconUrl).toBe('https://docs.example.com/favicon.ico');
    // Root /apple-touch-icon.png is automatically probed ahead of low-res /favicon.ico in iconCandidates
    expect(meta2.iconCandidates[0]).toBe('https://docs.example.com/apple-touch-icon.png');
  });

  it('prioritizes 512x512 / 180x180 HD icons & Web App Manifest icons over blurry 16x16 / 32x32 favicons and monochrome mask-icons', () => {
    const discourseHtml = `
      <html>
        <head>
          <title>LINUX DO - 新的理想型社区</title>
          <link rel="icon" type="image/png" href="/uploads/default/optimized/1X/small_32x32.png" />
          <link rel="mask-icon" href="/safari-pinned-tab.svg" color="#000000" />
          <link rel="apple-touch-icon" type="image/png" href="/uploads/default/optimized/3X/hd_180x180.png" />
          <link rel="manifest" href="/manifest.webmanifest" />
        </head>
      </html>
    `;
    const meta = extractHtmlMeta(discourseHtml, 'https://linux.do/t/topic/123');
    expect(meta.manifestUrl).toBe('https://linux.do/manifest.webmanifest');
    // 180x180 apple-touch-icon beats monochrome mask-icon SVG and 32x32 PNG!
    expect(meta.iconUrl).toBe('https://linux.do/uploads/default/optimized/3X/hd_180x180.png');

    const manifestIcons = extractManifestIconCandidates(
      JSON.stringify({
        icons: [
          { src: '/icons/icon-48.png', sizes: '48x48', type: 'image/png' },
          { src: '/icons/mono.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'monochrome' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        ],
      }),
      'https://linux.do/manifest.webmanifest'
    );
    expect(manifestIcons[0]?.url).toBe('https://linux.do/icons/icon-512.png');
    expect(manifestIcons[1]?.url).toBe('https://linux.do/icons/icon-192.png');
  });
});
