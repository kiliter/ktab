#!/usr/bin/env node
/**
 * ktab 离线品牌图标库索引同步脚本
 *
 * 功能：
 *  1. 扫描 packages/web/public/brand-icons/ 下的官方品牌图标（.svg / .png / .webp）
 *  2. 可选通过 --sync-from <dir> 从指定目录增量补齐缺失图标
 *  3. 自动生成 packages/web/public/brand-icons/brand-index.json，供 L1 离线图标匹配器使用
 *
 * 用法：
 *   node scripts/sync-brand-icons.mjs
 *   node scripts/sync-brand-icons.mjs --sync-from demo/public/brand-icons
 *   node scripts/sync-brand-icons.mjs --dir packages/web/public/brand-icons
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const SUPPORTED_EXTS = new Set([".svg", ".png", ".webp", ".ico"]);

/** 常用品牌与域名 / 关键词映射表，辅助 L1 离线精准匹配 */
const BRAND_METADATA = {
  baidu: { name: "百度", domains: ["baidu.com", "www.baidu.com"] },
  bilibili: { name: "哔哩哔哩", domains: ["bilibili.com", "www.bilibili.com"] },
  chatgpt: { name: "ChatGPT", domains: ["chatgpt.com", "chat.openai.com", "openai.com"] },
  chrome: { name: "Chrome", domains: ["chrome.google.com", "chromewebstore.google.com"] },
  claude: { name: "Claude", domains: ["claude.ai", "anthropic.com"] },
  cloudflare: { name: "Cloudflare", domains: ["cloudflare.com", "dash.cloudflare.com"] },
  confluence: { name: "Confluence", domains: ["atlassian.net/wiki", "confluence"] },
  docker: { name: "Docker", domains: ["docker.com", "hub.docker.com"] },
  dribbble: { name: "Dribbble", domains: ["dribbble.com"] },
  excalidraw: { name: "Excalidraw", domains: ["excalidraw.com"] },
  feishu: { name: "飞书", domains: ["feishu.cn", "larksuite.com"] },
  figma: { name: "Figma", domains: ["figma.com", "www.figma.com"] },
  github: { name: "GitHub", domains: ["github.com"] },
  gitlab: { name: "GitLab", domains: ["gitlab.com"] },
  google: { name: "Google", domains: ["google.com", "www.google.com"] },
  grafana: { name: "Grafana", domains: ["grafana.com"] },
  jenkins: { name: "Jenkins", domains: ["jenkins.io"] },
  jira: { name: "Jira", domains: ["atlassian.net", "jira"] },
  kubernetes: { name: "Kubernetes", domains: ["kubernetes.io"] },
  linear: { name: "Linear", domains: ["linear.app"] },
  lucky: { name: "Lucky", domains: ["lucky666.cn"] },
  nginx: { name: "Nginx", domains: ["nginx.org", "nginx.com"] },
  notion: { name: "Notion", domains: ["notion.so", "notion.site"] },
  pocketbase: { name: "PocketBase", domains: ["pocketbase.io"] },
  portainer: { name: "Portainer", domains: ["portainer.io"] },
  raycast: { name: "Raycast", domains: ["raycast.com"] },
  redis: { name: "Redis", domains: ["redis.io"] },
  slack: { name: "Slack", domains: ["slack.com", "app.slack.com"] },
  spotify: { name: "Spotify", domains: ["spotify.com", "open.spotify.com"] },
  synology: { name: "Synology", domains: ["synology.com", "quickconnect.to"] },
  vercel: { name: "Vercel", domains: ["vercel.com"] },
  vscode: { name: "VS Code", domains: ["code.visualstudio.com", "vscode.dev"] },
  youtube: { name: "YouTube", domains: ["youtube.com", "youtu.be"] },
};

function parseArgs(argv) {
  let targetDir = path.join(ROOT_DIR, "packages/web/public/brand-icons");
  let syncFrom = "";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir" && argv[i + 1]) {
      targetDir = path.resolve(ROOT_DIR, argv[++i]);
    } else if (arg === "--sync-from" && argv[i + 1]) {
      syncFrom = path.resolve(ROOT_DIR, argv[++i]);
    }
  }
  return { targetDir, syncFrom };
}

function syncMissingIcons(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) {
    console.warn(`[ktab] 同步源目录不存在，跳过复制：${srcDir}`);
    return 0;
  }
  fs.mkdirSync(dstDir, { recursive: true });
  let copied = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) continue;
    const dstPath = path.join(dstDir, entry.name);
    if (!fs.existsSync(dstPath)) {
      fs.copyFileSync(path.join(srcDir, entry.name), dstPath);
      copied++;
    }
  }
  return copied;
}

function main() {
  const { targetDir, syncFrom } = parseArgs(process.argv.slice(2));

  if (syncFrom) {
    const copied = syncMissingIcons(syncFrom, targetDir);
    console.log(`[ktab] 已从 ${path.relative(ROOT_DIR, syncFrom)} 增量同步 ${copied} 个图标`);
  }

  fs.mkdirSync(targetDir, { recursive: true });

  const entries = fs
    .readdirSync(targetDir, { withFileTypes: true })
    .filter((d) => d.isFile() && SUPPORTED_EXTS.has(path.extname(d.name).toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  // 若同一 slug 同时存在 svg 与 png，优先保留 svg
  const bySlug = new Map();
  for (const entry of entries) {
    const ext = path.extname(entry.name).toLowerCase();
    const slug = path.basename(entry.name, ext).toLowerCase();
    const fullPath = path.join(targetDir, entry.name);
    const stat = fs.statSync(fullPath);

    const existing = bySlug.get(slug);
    if (existing && existing.format === "svg" && ext !== ".svg") {
      continue;
    }

    const meta = BRAND_METADATA[slug] || {
      name: slug.charAt(0).toUpperCase() + slug.slice(1),
      domains: [],
    };

    bySlug.set(slug, {
      slug,
      name: meta.name,
      file: entry.name,
      path: `/brand-icons/${entry.name}`,
      format: ext.slice(1),
      sizeBytes: stat.size,
      domains: meta.domains,
    });
  }

  const icons = Array.from(bySlug.values()).sort((a, b) =>
    a.slug.localeCompare(b.slug)
  );

  const indexPayload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    count: icons.length,
    icons,
  };

  const outFile = path.join(targetDir, "brand-index.json");
  fs.writeFileSync(outFile, JSON.stringify(indexPayload, null, 2) + "\n", "utf8");

  console.log(
    `[ktab] 已索引 ${icons.length} 个离线品牌图标 -> ${path.relative(ROOT_DIR, outFile)}`
  );
}

main();
