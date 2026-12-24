#!/usr/bin/env node
/**
 * 生成统一的版本元数据 version.json（供 Docker 镜像内置 /pb/defaults/version.json、
 * 本地 packages/server/version.json 及 OTA 热更新包共同读取）。
 * 自动提取 packages/web/dist/index.html 中的入口脚本路径（entryScript），实现前端精确哈希对账。
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const opts = {
    version: process.env.KTAB_VERSION || "",
    commit: process.env.KTAB_COMMIT || "",
    channel: process.env.KTAB_CHANNEL || "",
    distDir: path.join(ROOT_DIR, "packages/web/dist"),
    outPaths: [],
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--version" && argv[i + 1]) {
      opts.version = argv[++i];
    } else if (arg === "--commit" && argv[i + 1]) {
      opts.commit = argv[++i];
    } else if (arg === "--channel" && argv[i + 1]) {
      opts.channel = argv[++i];
    } else if (arg === "--dist-dir" && argv[i + 1]) {
      opts.distDir = path.resolve(process.cwd(), argv[++i]);
    } else if (arg === "--out" && argv[i + 1]) {
      opts.outPaths.push(path.resolve(process.cwd(), argv[++i]));
    }
  }
  return opts;
}

function extractEntryScriptFromHtml(indexHtmlPath) {
  try {
    if (!fs.existsSync(indexHtmlPath)) return "";
    const html = fs.readFileSync(indexHtmlPath, "utf8");
    const m = html.match(/<script[^>]+src=["']([^"']*\/assets\/index-[^"']+\.js)["']/i);
    return m ? m[1] : "";
  } catch {
    return "";
  }
}

const opts = parseArgs(process.argv);
const pkgJson = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")
);

const rawVersion = String(opts.version || pkgJson.version || "1.0.0")
  .trim()
  .replace(/^[vV]/, "");

let commit = String(opts.commit || "").trim();
if (!commit) {
  try {
    commit = execSync("git rev-parse --short=8 HEAD", {
      cwd: ROOT_DIR,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf8")
      .trim();
  } catch {
    commit = "unknown";
  }
}

const entryScript = extractEntryScriptFromHtml(
  path.join(opts.distDir, "index.html")
);

const inferredChannel = rawVersion.includes("-") ? "beta" : "stable";
const payload = {
  version: rawVersion,
  tag: `v${rawVersion}`,
  channel: opts.channel || inferredChannel,
  commit,
  entryScript,
  builtAt: new Date().toISOString(),
};

const targets =
  opts.outPaths.length > 0
    ? opts.outPaths
    : [
        path.join(ROOT_DIR, "packages/server/version.json"),
        ...(fs.existsSync(opts.distDir)
          ? [path.join(opts.distDir, "version.json")]
          : []),
      ];

const serialized = JSON.stringify(payload, null, 2) + "\n";
for (const dest of targets) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, serialized, "utf8");
}

console.log(
  `[write-version-json] v${payload.version} (${payload.channel}, ${payload.commit}${
    entryScript ? `, ${entryScript}` : ""
  }) -> ${targets.map((p) => path.relative(ROOT_DIR, p) || p).join(", ")}`
);
