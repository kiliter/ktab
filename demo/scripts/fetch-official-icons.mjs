import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(import.meta.dirname, '../public/brand-icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

const CDN = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons';

const TARGETS = [
  { key: 'github', urls: [`${CDN}/svg/github.svg`, `${CDN}/png/github.png`] },
  { key: 'chatgpt', urls: [`${CDN}/svg/chatgpt.svg`, `${CDN}/svg/openai.svg`, `${CDN}/png/chatgpt.png`] },
  { key: 'claude', urls: [`${CDN}/svg/claude-ai.svg`, `${CDN}/svg/claude.svg`, `${CDN}/png/claude-ai.png`] },
  { key: 'figma', urls: [`${CDN}/svg/figma.svg`, `${CDN}/png/figma.png`] },
  { key: 'linear', urls: [`${CDN}/svg/linear.svg`, `${CDN}/png/linear.png`, 'https://linear.app/favicon.ico'] },
  { key: 'notion', urls: [`${CDN}/svg/notion.svg`, `${CDN}/png/notion.png`] },
  { key: 'vercel', urls: [`${CDN}/svg/vercel.svg`, `${CDN}/png/vercel.png`] },
  { key: 'cloudflare', urls: [`${CDN}/svg/cloudflare.svg`, `${CDN}/png/cloudflare.png`] },
  { key: 'gitlab', urls: [`${CDN}/svg/gitlab.svg`, `${CDN}/png/gitlab.png`] },
  { key: 'docker', urls: [`${CDN}/svg/docker.svg`, `${CDN}/png/docker.png`] },
  { key: 'grafana', urls: [`${CDN}/svg/grafana.svg`, `${CDN}/png/grafana.png`] },
  { key: 'synology', urls: [`${CDN}/svg/synology.svg`, `${CDN}/svg/synology-dsm.svg`, `${CDN}/png/synology.png`] },
  { key: 'jenkins', urls: [`${CDN}/svg/jenkins.svg`, `${CDN}/png/jenkins.png`] },
  { key: 'pocketbase', urls: [`${CDN}/svg/pocketbase.svg`, `${CDN}/png/pocketbase.png`, 'https://pocketbase.io/images/logo.svg'] },
  { key: 'youtube', urls: [`${CDN}/svg/youtube.svg`, `${CDN}/png/youtube.png`] },
  { key: 'bilibili', urls: [`${CDN}/svg/bilibili.svg`, `${CDN}/png/bilibili.png`, 'https://www.bilibili.com/favicon.ico'] },
  { key: 'dribbble', urls: [`${CDN}/svg/dribbble.svg`, `${CDN}/png/dribbble.png`, 'https://cdn.dribbble.com/assets/favicon-b38525134603b9513174ec887944bde1a869eb6cd414f4d640ee48ab2a15a26b.ico'] },
  { key: 'excalidraw', urls: [`${CDN}/svg/excalidraw.svg`, `${CDN}/png/excalidraw.png`, 'https://excalidraw.com/favicon-32x32.png'] },
  { key: 'feishu', urls: [`${CDN}/svg/lark.svg`, `${CDN}/svg/feishu.svg`, 'https://www.feishu.cn/favicon.ico', 'https://p1-hera.feishucdn.com/tos-cn-i-jbbdkfciu3/84a9f036fe2b44f9f07de0841291248b~tplv-jbbdkfciu3-image:0:0.image'] },
  { key: 'lucky', urls: [`${CDN}/svg/lucky.svg`, `${CDN}/png/lucky.png`, 'https://lucky666.cn/favicon.ico', 'https://lucky666.cn/img/logo.png'] },
  { key: 'portainer', urls: [`${CDN}/svg/portainer.svg`, `${CDN}/png/portainer.png`] },
  { key: 'raycast', urls: [`${CDN}/svg/raycast.svg`, `${CDN}/png/raycast.png`, 'https://www.raycast.com/favicon-production.png'] },
  { key: 'google', urls: [`${CDN}/svg/google.svg`, `${CDN}/png/google.png`] },
  { key: 'baidu', urls: [`${CDN}/svg/baidu.svg`, 'https://www.baidu.com/favicon.ico'] },
];

const results = {};

for (const t of TARGETS) {
  let saved = null;
  for (const url of t.urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100) continue;
      const head = buf.slice(0, 64).toString('utf8').toLowerCase();
      if (head.includes('<!doctype html') || head.includes('<html')) continue;

      let ext = '.png';
      if (url.endsWith('.svg') || head.includes('<svg')) ext = '.svg';
      else if (url.endsWith('.ico')) ext = '.ico';
      else if (url.endsWith('.webp')) ext = '.webp';

      const filename = `${t.key}${ext}`;
      fs.writeFileSync(path.join(OUT_DIR, filename), buf);
      saved = { filename, url, bytes: buf.length };
      break;
    } catch {
      // try next url
    }
  }
  results[t.key] = saved;
  console.log(saved ? `OK  ${t.key.padEnd(12)} -> ${saved.filename} (${saved.bytes}B)` : `MISS ${t.key}`);
}
