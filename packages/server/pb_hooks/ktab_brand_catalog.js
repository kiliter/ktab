// ktab 服务端 Goja JSVM 离线品牌图标目录与词边界安全匹配器（与 packages/web/src/data/brandIcons.ts 严格同源，由单测守卫一致性）
// 注意：文件名不以 .pb.js 结尾，供 ktab_agent.js 通过 require(__hooks + "/ktab_brand_catalog.js") 加载。
"use strict";

const BRAND_ICON_CATEGORIES = [
  {
    "id": "all",
    "label": "全部"
  },
  {
    "id": "nas",
    "label": "NAS 自托管"
  },
  {
    "id": "dev",
    "label": "开发运维"
  },
  {
    "id": "ai",
    "label": "AI 大模型"
  },
  {
    "id": "productivity",
    "label": "效率设计"
  },
  {
    "id": "social",
    "label": "社交影音"
  }
];

const BRAND_ICONS = [
  {
    "slug": "synology",
    "name": "群晖 DSM",
    "category": "nas",
    "src": "/brand-icons/synology.svg",
    "defaultUrl": "http://192.168.1.10:5000",
    "accent": "#2563EB",
    "keywords": [
      "synology",
      "dsm",
      "nas",
      "群晖",
      "5000",
      "5001"
    ]
  },
  {
    "slug": "proxmox",
    "name": "Proxmox VE",
    "category": "nas",
    "src": "/brand-icons/proxmox.svg",
    "defaultUrl": "https://192.168.1.10:8006",
    "accent": "#E57000",
    "keywords": [
      "proxmox",
      "pve",
      "虚拟机",
      "8006",
      "nas"
    ]
  },
  {
    "slug": "unraid",
    "name": "Unraid",
    "category": "nas",
    "src": "/brand-icons/unraid.svg",
    "defaultUrl": "http://192.168.1.10",
    "accent": "#F15A2C",
    "keywords": [
      "unraid",
      "nas",
      "阵列"
    ]
  },
  {
    "slug": "truenas",
    "name": "TrueNAS",
    "category": "nas",
    "src": "/brand-icons/truenas.svg",
    "defaultUrl": "http://192.168.1.10",
    "accent": "#0095D5",
    "keywords": [
      "truenas",
      "freenas",
      "zfs",
      "nas"
    ]
  },
  {
    "slug": "openwrt",
    "name": "OpenWrt",
    "category": "nas",
    "src": "/brand-icons/openwrt.svg",
    "defaultUrl": "http://192.168.1.1",
    "accent": "#00B5E2",
    "keywords": [
      "openwrt",
      "istoreos",
      "软路由",
      "路由器",
      "router",
      "immortalwrt"
    ]
  },
  {
    "slug": "lucky",
    "name": "Lucky 反代",
    "category": "nas",
    "src": "/brand-icons/lucky.png",
    "defaultUrl": "http://192.168.1.10:16601",
    "accent": "#06B6D4",
    "keywords": [
      "lucky",
      "ddns",
      "反代",
      "16601",
      "proxy",
      "stun"
    ]
  },
  {
    "slug": "1panel",
    "name": "1Panel",
    "category": "nas",
    "src": "/brand-icons/1panel.svg",
    "defaultUrl": "http://192.168.1.10:8080",
    "accent": "#005EEB",
    "keywords": [
      "1panel",
      "面板",
      "运维面板",
      "panel"
    ]
  },
  {
    "slug": "casaos",
    "name": "CasaOS",
    "category": "nas",
    "src": "/brand-icons/casaos.svg",
    "defaultUrl": "http://192.168.1.10:80",
    "accent": "#00A9FF",
    "keywords": [
      "casaos",
      "zimaboard",
      "nas"
    ]
  },
  {
    "slug": "home-assistant",
    "name": "Home Assistant",
    "category": "nas",
    "src": "/brand-icons/home-assistant.svg",
    "defaultUrl": "http://192.168.1.10:8123",
    "accent": "#18BCF2",
    "keywords": [
      "home-assistant",
      "ha",
      "hass",
      "智能家居",
      "8123"
    ]
  },
  {
    "slug": "emby",
    "name": "Emby",
    "category": "nas",
    "src": "/brand-icons/emby.svg",
    "defaultUrl": "http://192.168.1.10:8096",
    "accent": "#52B54B",
    "keywords": [
      "emby",
      "影音",
      "媒体库",
      "8096",
      "nas"
    ]
  },
  {
    "slug": "jellyfin",
    "name": "Jellyfin",
    "category": "nas",
    "src": "/brand-icons/jellyfin.svg",
    "defaultUrl": "http://192.168.1.10:8096",
    "accent": "#00A4DC",
    "keywords": [
      "jellyfin",
      "影音",
      "媒体库",
      "8096",
      "nas"
    ]
  },
  {
    "slug": "plex",
    "name": "Plex",
    "category": "nas",
    "src": "/brand-icons/plex.svg",
    "defaultUrl": "http://192.168.1.10:32400/web",
    "accent": "#E5A00D",
    "keywords": [
      "plex",
      "影音",
      "媒体库",
      "32400"
    ]
  },
  {
    "slug": "alist",
    "name": "AList / OpenList",
    "category": "nas",
    "src": "/brand-icons/alist.svg",
    "defaultUrl": "http://192.168.1.10:5244",
    "accent": "#00A3FF",
    "keywords": [
      "alist",
      "openlist",
      "网盘",
      "webdav",
      "5244"
    ]
  },
  {
    "slug": "cloudreve",
    "name": "Cloudreve",
    "category": "nas",
    "src": "/brand-icons/cloudreve.svg",
    "defaultUrl": "http://192.168.1.10:5212",
    "accent": "#1976D2",
    "keywords": [
      "cloudreve",
      "私有云",
      "网盘",
      "5212"
    ]
  },
  {
    "slug": "immich",
    "name": "Immich 相册",
    "category": "nas",
    "src": "/brand-icons/immich.svg",
    "defaultUrl": "http://192.168.1.10:2283",
    "accent": "#4250AF",
    "keywords": [
      "immich",
      "相册",
      "照片",
      "photo",
      "2283"
    ]
  },
  {
    "slug": "nextcloud",
    "name": "Nextcloud",
    "category": "nas",
    "src": "/brand-icons/nextcloud.svg",
    "defaultUrl": "https://nextcloud.com",
    "accent": "#0082C9",
    "keywords": [
      "nextcloud",
      "私有云",
      "网盘",
      "webdav"
    ]
  },
  {
    "slug": "qbittorrent",
    "name": "qBittorrent",
    "category": "nas",
    "src": "/brand-icons/qbittorrent.svg",
    "defaultUrl": "http://192.168.1.10:8080",
    "accent": "#2F67BA",
    "keywords": [
      "qbittorrent",
      "qb",
      "pt",
      "bt",
      "下载"
    ]
  },
  {
    "slug": "transmission",
    "name": "Transmission",
    "category": "nas",
    "src": "/brand-icons/transmission.svg",
    "defaultUrl": "http://192.168.1.10:9091",
    "accent": "#B50D0D",
    "keywords": [
      "transmission",
      "tr",
      "pt",
      "bt",
      "下载",
      "9091"
    ]
  },
  {
    "slug": "aria2",
    "name": "Aria2 / AriaNg",
    "category": "nas",
    "src": "/brand-icons/aria2.png",
    "defaultUrl": "http://192.168.1.10:6880",
    "accent": "#2563EB",
    "keywords": [
      "aria2",
      "ariang",
      "下载",
      "6800"
    ]
  },
  {
    "slug": "adguard-home",
    "name": "AdGuard Home",
    "category": "nas",
    "src": "/brand-icons/adguard-home.svg",
    "defaultUrl": "http://192.168.1.10:3000",
    "accent": "#68BC71",
    "keywords": [
      "adguard",
      "adguard-home",
      "dns",
      "去广告"
    ]
  },
  {
    "slug": "tailscale",
    "name": "Tailscale",
    "category": "nas",
    "src": "/brand-icons/tailscale.svg",
    "defaultUrl": "https://login.tailscale.com/admin",
    "accent": "#242424",
    "keywords": [
      "tailscale",
      "headscale",
      "组网",
      "内网穿透",
      "vpn"
    ]
  },
  {
    "slug": "bitwarden",
    "name": "Bitwarden / Vaultwarden",
    "category": "nas",
    "src": "/brand-icons/bitwarden.svg",
    "defaultUrl": "https://vault.bitwarden.com",
    "accent": "#175DDC",
    "keywords": [
      "bitwarden",
      "vaultwarden",
      "密码管理",
      "passkey"
    ]
  },
  {
    "slug": "uptime-kuma",
    "name": "Uptime Kuma",
    "category": "nas",
    "src": "/brand-icons/uptime-kuma.svg",
    "defaultUrl": "http://192.168.1.10:3001",
    "accent": "#5CDD8B",
    "keywords": [
      "uptime-kuma",
      "uptime",
      "探针",
      "监控",
      "3001"
    ]
  },
  {
    "slug": "navidrome",
    "name": "Navidrome 音乐",
    "category": "nas",
    "src": "/brand-icons/navidrome.svg",
    "defaultUrl": "http://192.168.1.10:4533",
    "accent": "#0084FF",
    "keywords": [
      "navidrome",
      "subsonic",
      "音乐",
      "4533"
    ]
  },
  {
    "slug": "audiobookshelf",
    "name": "Audiobookshelf",
    "category": "nas",
    "src": "/brand-icons/audiobookshelf.svg",
    "defaultUrl": "http://192.168.1.10:13378",
    "accent": "#C48A2A",
    "keywords": [
      "audiobookshelf",
      "有声书",
      "播客",
      "13378"
    ]
  },
  {
    "slug": "nginx-proxy-manager",
    "name": "Nginx Proxy Manager",
    "category": "nas",
    "src": "/brand-icons/nginx-proxy-manager.svg",
    "defaultUrl": "http://192.168.1.10:81",
    "accent": "#F15B2A",
    "keywords": [
      "nginx-proxy-manager",
      "npm",
      "81",
      "反代",
      "ssl"
    ]
  },
  {
    "slug": "paperless-ngx",
    "name": "Paperless-ngx",
    "category": "nas",
    "src": "/brand-icons/paperless-ngx.svg",
    "defaultUrl": "http://192.168.1.10:8000",
    "accent": "#17541F",
    "keywords": [
      "paperless",
      "paperless-ngx",
      "文档管理",
      "无纸化"
    ]
  },
  {
    "slug": "memos",
    "name": "Memos",
    "category": "nas",
    "src": "/brand-icons/memos.svg",
    "defaultUrl": "http://192.168.1.10:5230",
    "accent": "#0F766E",
    "keywords": [
      "memos",
      "闪念",
      "笔记",
      "5230"
    ]
  },
  {
    "slug": "qinglong",
    "name": "青龙面板",
    "category": "nas",
    "src": "/brand-icons/qinglong.svg",
    "defaultUrl": "http://192.168.1.10:5700",
    "accent": "#2563EB",
    "keywords": [
      "qinglong",
      "青龙",
      "定时任务",
      "5700"
    ]
  },
  {
    "slug": "clash",
    "name": "Clash / Mihomo",
    "category": "nas",
    "src": "/brand-icons/clash.png",
    "defaultUrl": "http://127.0.0.1:9090/ui",
    "accent": "#1D4ED8",
    "keywords": [
      "clash",
      "mihomo",
      "metacubexd",
      "代理",
      "9090"
    ]
  },
  {
    "slug": "github",
    "name": "GitHub",
    "category": "dev",
    "src": "/brand-icons/github.svg",
    "defaultUrl": "https://github.com",
    "accent": "#181717",
    "keywords": [
      "github.com",
      "github",
      "git",
      "开源",
      "代码"
    ]
  },
  {
    "slug": "gitlab",
    "name": "GitLab",
    "category": "dev",
    "src": "/brand-icons/gitlab.svg",
    "defaultUrl": "https://gitlab.com",
    "accent": "#FC6D26",
    "keywords": [
      "gitlab",
      "git.corp",
      "code.internal",
      "代码"
    ]
  },
  {
    "slug": "gitea",
    "name": "Gitea",
    "category": "dev",
    "src": "/brand-icons/gitea.svg",
    "defaultUrl": "https://gitea.com",
    "accent": "#609926",
    "keywords": [
      "gitea",
      "forgejo",
      "自建git",
      "代码"
    ]
  },
  {
    "slug": "gitee",
    "name": "Gitee 码云",
    "category": "dev",
    "src": "/brand-icons/gitee.svg",
    "defaultUrl": "https://gitee.com",
    "accent": "#C71D23",
    "keywords": [
      "gitee",
      "码云",
      "git"
    ]
  },
  {
    "slug": "docker",
    "name": "Docker Hub",
    "category": "dev",
    "src": "/brand-icons/docker.svg",
    "defaultUrl": "https://hub.docker.com",
    "accent": "#0EA5E9",
    "keywords": [
      "docker",
      "hub.docker.com",
      "容器",
      "镜像"
    ]
  },
  {
    "slug": "portainer",
    "name": "Portainer",
    "category": "dev",
    "src": "/brand-icons/portainer.svg",
    "defaultUrl": "https://192.168.1.10:9443",
    "accent": "#13BEF9",
    "keywords": [
      "portainer",
      "9000",
      "9443",
      "容器管理"
    ]
  },
  {
    "slug": "kubernetes",
    "name": "Kubernetes",
    "category": "dev",
    "src": "/brand-icons/kubernetes.svg",
    "defaultUrl": "https://kubernetes.io",
    "accent": "#326CE5",
    "keywords": [
      "k8s",
      "kubernetes",
      "集群",
      "无纸化"
    ]
  },
  {
    "slug": "grafana",
    "name": "Grafana",
    "category": "dev",
    "src": "/brand-icons/grafana.svg",
    "defaultUrl": "http://localhost:3000",
    "accent": "#F59E0B",
    "keywords": [
      "grafana",
      "monitor",
      "监控",
      "大盘"
    ]
  },
  {
    "slug": "prometheus",
    "name": "Prometheus",
    "category": "dev",
    "src": "/brand-icons/prometheus.svg",
    "defaultUrl": "http://localhost:9090",
    "accent": "#E6522C",
    "keywords": [
      "prometheus",
      "普罗米修斯",
      "监控",
      "9090"
    ]
  },
  {
    "slug": "jenkins",
    "name": "Jenkins",
    "category": "dev",
    "src": "/brand-icons/jenkins.svg",
    "defaultUrl": "http://localhost:8080",
    "accent": "#D33833",
    "keywords": [
      "jenkins",
      "ci",
      "cd",
      "build",
      "发版"
    ]
  },
  {
    "slug": "nginx",
    "name": "Nginx",
    "category": "dev",
    "src": "/brand-icons/nginx.svg",
    "defaultUrl": "https://nginx.org",
    "accent": "#009639",
    "keywords": [
      "nginx",
      "gateway",
      "网关",
      "反代"
    ]
  },
  {
    "slug": "redis",
    "name": "Redis",
    "category": "dev",
    "src": "/brand-icons/redis.svg",
    "defaultUrl": "https://redis.io",
    "accent": "#DC382D",
    "keywords": [
      "redis",
      "cache",
      "缓存",
      "6379"
    ]
  },
  {
    "slug": "postgresql",
    "name": "PostgreSQL",
    "category": "dev",
    "src": "/brand-icons/postgresql.svg",
    "defaultUrl": "https://www.postgresql.org",
    "accent": "#336791",
    "keywords": [
      "postgresql",
      "postgres",
      "pg",
      "数据库"
    ]
  },
  {
    "slug": "mysql",
    "name": "MySQL",
    "category": "dev",
    "src": "/brand-icons/mysql.svg",
    "defaultUrl": "https://www.mysql.com",
    "accent": "#4479A1",
    "keywords": [
      "mysql",
      "mariadb",
      "数据库",
      "3306"
    ]
  },
  {
    "slug": "mongodb",
    "name": "MongoDB",
    "category": "dev",
    "src": "/brand-icons/mongodb.svg",
    "defaultUrl": "https://www.mongodb.com",
    "accent": "#47A248",
    "keywords": [
      "mongodb",
      "mongo",
      "nosql",
      "数据库"
    ]
  },
  {
    "slug": "pocketbase",
    "name": "PocketBase",
    "category": "dev",
    "src": "/brand-icons/pocketbase.svg",
    "defaultUrl": "http://127.0.0.1:8090/_/",
    "accent": "#0D9488",
    "keywords": [
      "pocketbase",
      "8090",
      "pb",
      "ktab",
      "sqlite"
    ]
  },
  {
    "slug": "supabase",
    "name": "Supabase",
    "category": "dev",
    "src": "/brand-icons/supabase.svg",
    "defaultUrl": "https://supabase.com/dashboard",
    "accent": "#3ECF8E",
    "keywords": [
      "supabase",
      "baas",
      "postgres"
    ]
  },
  {
    "slug": "cloudflare",
    "name": "Cloudflare",
    "category": "dev",
    "src": "/brand-icons/cloudflare.svg",
    "defaultUrl": "https://dash.cloudflare.com",
    "accent": "#F38020",
    "keywords": [
      "cloudflare",
      "cf",
      "dns",
      "workers",
      "cdn"
    ]
  },
  {
    "slug": "vercel",
    "name": "Vercel",
    "category": "dev",
    "src": "/brand-icons/vercel.svg",
    "defaultUrl": "https://vercel.com/dashboard",
    "accent": "#0F172A",
    "keywords": [
      "vercel",
      "nextjs",
      "前端部署"
    ]
  },
  {
    "slug": "aws",
    "name": "AWS 控制台",
    "category": "dev",
    "src": "/brand-icons/aws.svg",
    "defaultUrl": "https://console.aws.amazon.com",
    "accent": "#FF9900",
    "keywords": [
      "aws",
      "amazon",
      "亚马逊云",
      "s3"
    ]
  },
  {
    "slug": "aliyun",
    "name": "阿里云",
    "category": "dev",
    "src": "/brand-icons/aliyun.svg",
    "defaultUrl": "https://home.console.aliyun.com",
    "accent": "#FF6A00",
    "keywords": [
      "aliyun",
      "alibaba",
      "阿里云",
      "ecs",
      "oss"
    ]
  },
  {
    "slug": "tencent-cloud",
    "name": "腾讯云",
    "category": "dev",
    "src": "/brand-icons/tencent-cloud.ico",
    "defaultUrl": "https://console.cloud.tencent.com",
    "accent": "#0052D9",
    "keywords": [
      "tencent",
      "qcloud",
      "腾讯云",
      "轻量服务器"
    ]
  },
  {
    "slug": "vscode",
    "name": "VS Code Web",
    "category": "dev",
    "src": "/brand-icons/vscode.svg",
    "defaultUrl": "https://vscode.dev",
    "accent": "#007ACC",
    "keywords": [
      "vscode",
      "code",
      "ide",
      "编辑器"
    ]
  },
  {
    "slug": "jetbrains",
    "name": "JetBrains",
    "category": "dev",
    "src": "/brand-icons/jetbrains.svg",
    "defaultUrl": "https://www.jetbrains.com",
    "accent": "#000000",
    "keywords": [
      "jetbrains",
      "idea",
      "webstorm",
      "goland",
      "pycharm"
    ]
  },
  {
    "slug": "postman",
    "name": "Postman",
    "category": "dev",
    "src": "/brand-icons/postman.svg",
    "defaultUrl": "https://web.postman.co",
    "accent": "#FF6C37",
    "keywords": [
      "postman",
      "api",
      "接口调试"
    ]
  },
  {
    "slug": "apifox",
    "name": "Apifox",
    "category": "dev",
    "src": "/brand-icons/apifox.png",
    "defaultUrl": "https://app.apifox.com",
    "accent": "#F35627",
    "keywords": [
      "apifox",
      "api",
      "接口文档",
      "调试"
    ]
  },
  {
    "slug": "jira",
    "name": "Jira",
    "category": "dev",
    "src": "/brand-icons/jira.svg",
    "defaultUrl": "https://www.atlassian.com/software/jira",
    "accent": "#2684FF",
    "keywords": [
      "jira",
      "需求",
      "工单",
      "缺陷"
    ]
  },
  {
    "slug": "confluence",
    "name": "Confluence",
    "category": "dev",
    "src": "/brand-icons/confluence.svg",
    "defaultUrl": "https://www.atlassian.com/software/confluence",
    "accent": "#2684FF",
    "keywords": [
      "confluence",
      "wiki",
      "oa",
      "知识库"
    ]
  },
  {
    "slug": "linear",
    "name": "Linear",
    "category": "dev",
    "src": "/brand-icons/linear.svg",
    "defaultUrl": "https://linear.app",
    "accent": "#5E6AD2",
    "keywords": [
      "linear",
      "issue",
      "项目管理"
    ]
  },
  {
    "slug": "sentry",
    "name": "Sentry",
    "category": "dev",
    "src": "/brand-icons/sentry.svg",
    "defaultUrl": "https://sentry.io",
    "accent": "#362D59",
    "keywords": [
      "sentry",
      "报错",
      "日志监控"
    ]
  },
  {
    "slug": "stackoverflow",
    "name": "Stack Overflow",
    "category": "dev",
    "src": "/brand-icons/stackoverflow.svg",
    "defaultUrl": "https://stackoverflow.com",
    "accent": "#F58025",
    "keywords": [
      "stackoverflow",
      "问答",
      "编程"
    ]
  },
  {
    "slug": "mdn",
    "name": "MDN Web Docs",
    "category": "dev",
    "src": "/brand-icons/mdn.svg",
    "defaultUrl": "https://developer.mozilla.org/zh-CN/",
    "accent": "#1B1B1B",
    "keywords": [
      "mdn",
      "mozilla",
      "前端文档",
      "css",
      "js"
    ]
  },
  {
    "slug": "npm",
    "name": "npm Registry",
    "category": "dev",
    "src": "/brand-icons/npm.svg",
    "defaultUrl": "https://www.npmjs.com",
    "accent": "#CB3837",
    "keywords": [
      "npm",
      "nodejs",
      "pnpm",
      "包管理"
    ]
  },
  {
    "slug": "hacker-news",
    "name": "Hacker News",
    "category": "dev",
    "src": "/brand-icons/hacker-news.svg",
    "defaultUrl": "https://news.ycombinator.com",
    "accent": "#FF6600",
    "keywords": [
      "hacker-news",
      "hn",
      "yc",
      "极客新闻"
    ]
  },
  {
    "slug": "v2ex",
    "name": "V2EX",
    "category": "dev",
    "src": "/brand-icons/v2ex.png",
    "defaultUrl": "https://www.v2ex.com",
    "accent": "#333344",
    "keywords": [
      "v2ex",
      "程序员社区",
      "创意工作者"
    ]
  },
  {
    "slug": "juejin",
    "name": "稀土掘金",
    "category": "dev",
    "src": "/brand-icons/juejin.svg",
    "defaultUrl": "https://juejin.cn",
    "accent": "#1E80FF",
    "keywords": [
      "juejin",
      "掘金",
      "技术博客"
    ]
  },
  {
    "slug": "chatgpt",
    "name": "ChatGPT",
    "category": "ai",
    "src": "/brand-icons/chatgpt.svg",
    "defaultUrl": "https://chatgpt.com",
    "accent": "#10A37F",
    "keywords": [
      "chatgpt",
      "openai",
      "gpt",
      "ai"
    ]
  },
  {
    "slug": "claude",
    "name": "Claude",
    "category": "ai",
    "src": "/brand-icons/claude.svg",
    "defaultUrl": "https://claude.ai",
    "accent": "#D97757",
    "keywords": [
      "claude",
      "anthropic",
      "ai"
    ]
  },
  {
    "slug": "gemini",
    "name": "Google Gemini",
    "category": "ai",
    "src": "/brand-icons/gemini.svg",
    "defaultUrl": "https://gemini.google.com",
    "accent": "#4285F4",
    "keywords": [
      "gemini",
      "google ai",
      "bard",
      "ai"
    ]
  },
  {
    "slug": "deepseek",
    "name": "DeepSeek 深度求索",
    "category": "ai",
    "src": "/brand-icons/deepseek.svg",
    "defaultUrl": "https://chat.deepseek.com",
    "accent": "#4D6BFE",
    "keywords": [
      "deepseek",
      "深度求索",
      "ai",
      "大模型"
    ]
  },
  {
    "slug": "grok",
    "name": "Grok",
    "category": "ai",
    "src": "/brand-icons/grok.svg",
    "defaultUrl": "https://grok.com",
    "accent": "#111827",
    "keywords": [
      "grok",
      "xai",
      "马斯克",
      "ai"
    ]
  },
  {
    "slug": "perplexity",
    "name": "Perplexity",
    "category": "ai",
    "src": "/brand-icons/perplexity.svg",
    "defaultUrl": "https://www.perplexity.ai",
    "accent": "#20808D",
    "keywords": [
      "perplexity",
      "ai搜索",
      "ai"
    ]
  },
  {
    "slug": "kimi",
    "name": "Kimi 智能助手",
    "category": "ai",
    "src": "/brand-icons/kimi.ico",
    "defaultUrl": "https://www.kimi.com",
    "accent": "#1F2937",
    "keywords": [
      "kimi",
      "moonshot",
      "月之暗面",
      "ai"
    ]
  },
  {
    "slug": "huggingface",
    "name": "Hugging Face",
    "category": "ai",
    "src": "/brand-icons/huggingface.svg",
    "defaultUrl": "https://huggingface.co",
    "accent": "#FFD21E",
    "keywords": [
      "huggingface",
      "hf",
      "模型库",
      "ai"
    ]
  },
  {
    "slug": "ollama",
    "name": "Ollama",
    "category": "ai",
    "src": "/brand-icons/ollama.svg",
    "defaultUrl": "https://ollama.com",
    "accent": "#111827",
    "keywords": [
      "ollama",
      "本地大模型",
      "llm",
      "11434"
    ]
  },
  {
    "slug": "open-webui",
    "name": "Open WebUI",
    "category": "ai",
    "src": "/brand-icons/open-webui.svg",
    "defaultUrl": "http://localhost:3000",
    "accent": "#1E293B",
    "keywords": [
      "open-webui",
      "webui",
      "ollama",
      "自建ai"
    ]
  },
  {
    "slug": "dify",
    "name": "Dify",
    "category": "ai",
    "src": "/brand-icons/dify.png",
    "defaultUrl": "https://cloud.dify.ai",
    "accent": "#155EEF",
    "keywords": [
      "dify",
      "agent",
      "智能体",
      "工作流",
      "rag"
    ]
  },
  {
    "slug": "midjourney",
    "name": "Midjourney",
    "category": "ai",
    "src": "/brand-icons/midjourney.png",
    "defaultUrl": "https://www.midjourney.com",
    "accent": "#1E293B",
    "keywords": [
      "midjourney",
      "mj",
      "ai绘画"
    ]
  },
  {
    "slug": "feishu",
    "name": "飞书",
    "category": "productivity",
    "src": "/brand-icons/feishu.svg",
    "defaultUrl": "https://www.feishu.cn",
    "accent": "#00D6B9",
    "keywords": [
      "feishu",
      "lark",
      "飞书",
      "办公"
    ]
  },
  {
    "slug": "dingtalk",
    "name": "钉钉",
    "category": "productivity",
    "src": "/brand-icons/dingtalk.png",
    "defaultUrl": "https://www.dingtalk.com",
    "accent": "#0089FF",
    "keywords": [
      "dingtalk",
      "钉钉",
      "办公"
    ]
  },
  {
    "slug": "notion",
    "name": "Notion",
    "category": "productivity",
    "src": "/brand-icons/notion.svg",
    "defaultUrl": "https://www.notion.so",
    "accent": "#334155",
    "keywords": [
      "notion",
      "笔记",
      "知识库"
    ]
  },
  {
    "slug": "obsidian",
    "name": "Obsidian",
    "category": "productivity",
    "src": "/brand-icons/obsidian.svg",
    "defaultUrl": "https://obsidian.md",
    "accent": "#7C3AED",
    "keywords": [
      "obsidian",
      "markdown",
      "双链笔记"
    ]
  },
  {
    "slug": "siyuan",
    "name": "思源笔记",
    "category": "productivity",
    "src": "/brand-icons/siyuan.svg",
    "defaultUrl": "http://127.0.0.1:6806",
    "accent": "#D23F31",
    "keywords": [
      "siyuan",
      "思源笔记",
      "知识库",
      "6806"
    ]
  },
  {
    "slug": "yuque",
    "name": "语雀",
    "category": "productivity",
    "src": "/brand-icons/yuque.svg",
    "defaultUrl": "https://www.yuque.com",
    "accent": "#25B864",
    "keywords": [
      "yuque",
      "语雀",
      "文档",
      "知识库"
    ]
  },
  {
    "slug": "figma",
    "name": "Figma",
    "category": "productivity",
    "src": "/brand-icons/figma.svg",
    "defaultUrl": "https://www.figma.com",
    "accent": "#A259FF",
    "keywords": [
      "figma",
      "ui",
      "原型",
      "设计"
    ]
  },
  {
    "slug": "excalidraw",
    "name": "Excalidraw",
    "category": "productivity",
    "src": "/brand-icons/excalidraw.svg",
    "defaultUrl": "https://excalidraw.com",
    "accent": "#6965DB",
    "keywords": [
      "excalidraw",
      "白板",
      "架构图",
      "画图"
    ]
  },
  {
    "slug": "dribbble",
    "name": "Dribbble",
    "category": "productivity",
    "src": "/brand-icons/dribbble.svg",
    "defaultUrl": "https://dribbble.com",
    "accent": "#EA4C89",
    "keywords": [
      "dribbble",
      "设计灵感",
      "ui"
    ]
  },
  {
    "slug": "canva",
    "name": "Canva 可画",
    "category": "productivity",
    "src": "/brand-icons/canva.png",
    "defaultUrl": "https://www.canva.com",
    "accent": "#00C4CC",
    "keywords": [
      "canva",
      "可画",
      "海报",
      "设计"
    ]
  },
  {
    "slug": "slack",
    "name": "Slack",
    "category": "productivity",
    "src": "/brand-icons/slack.svg",
    "defaultUrl": "https://app.slack.com",
    "accent": "#4A154B",
    "keywords": [
      "slack",
      "协作",
      "沟通"
    ]
  },
  {
    "slug": "raycast",
    "name": "Raycast",
    "category": "productivity",
    "src": "/brand-icons/raycast.png",
    "defaultUrl": "https://www.raycast.com",
    "accent": "#FF6363",
    "keywords": [
      "raycast",
      "效率启动器",
      "mac"
    ]
  },
  {
    "slug": "google-drive",
    "name": "Google Drive",
    "category": "productivity",
    "src": "/brand-icons/google-drive.svg",
    "defaultUrl": "https://drive.google.com",
    "accent": "#1FA463",
    "keywords": [
      "google-drive",
      "gdrive",
      "谷歌云盘",
      "网盘"
    ]
  },
  {
    "slug": "gmail",
    "name": "Gmail",
    "category": "productivity",
    "src": "/brand-icons/gmail.svg",
    "defaultUrl": "https://mail.google.com",
    "accent": "#EA4335",
    "keywords": [
      "gmail",
      "email",
      "谷歌邮箱",
      "邮件"
    ]
  },
  {
    "slug": "baidu-netdisk",
    "name": "百度网盘",
    "category": "productivity",
    "src": "/brand-icons/baidu-netdisk.png",
    "defaultUrl": "https://pan.baidu.com",
    "accent": "#06A7FF",
    "keywords": [
      "baidu-netdisk",
      "pan.baidu",
      "百度网盘",
      "网盘"
    ]
  },
  {
    "slug": "aliyundrive",
    "name": "阿里云盘",
    "category": "productivity",
    "src": "/brand-icons/aliyundrive.ico",
    "defaultUrl": "https://www.alipan.com",
    "accent": "#637DFF",
    "keywords": [
      "aliyundrive",
      "alipan",
      "阿里云盘",
      "网盘"
    ]
  },
  {
    "slug": "bilibili",
    "name": "哔哩哔哩",
    "category": "social",
    "src": "/brand-icons/bilibili.svg",
    "defaultUrl": "https://www.bilibili.com",
    "accent": "#FB7299",
    "keywords": [
      "bilibili",
      "b站",
      "哔哩哔哩",
      "视频"
    ]
  },
  {
    "slug": "youtube",
    "name": "YouTube",
    "category": "social",
    "src": "/brand-icons/youtube.svg",
    "defaultUrl": "https://www.youtube.com",
    "accent": "#FF0000",
    "keywords": [
      "youtube",
      "ytb",
      "油管",
      "视频"
    ]
  },
  {
    "slug": "x",
    "name": "X (Twitter)",
    "category": "social",
    "src": "/brand-icons/x.svg",
    "defaultUrl": "https://x.com",
    "accent": "#0F1419",
    "keywords": [
      "x.com",
      "twitter",
      "推特",
      "社交"
    ]
  },
  {
    "slug": "reddit",
    "name": "Reddit",
    "category": "social",
    "src": "/brand-icons/reddit.svg",
    "defaultUrl": "https://www.reddit.com",
    "accent": "#FF4500",
    "keywords": [
      "reddit",
      "社区",
      "论坛"
    ]
  },
  {
    "slug": "discord",
    "name": "Discord",
    "category": "social",
    "src": "/brand-icons/discord.svg",
    "defaultUrl": "https://discord.com/app",
    "accent": "#5865F2",
    "keywords": [
      "discord",
      "dc",
      "语音",
      "社区"
    ]
  },
  {
    "slug": "telegram",
    "name": "Telegram",
    "category": "social",
    "src": "/brand-icons/telegram.svg",
    "defaultUrl": "https://web.telegram.org",
    "accent": "#26A5E4",
    "keywords": [
      "telegram",
      "tg",
      "电报",
      "聊天"
    ]
  },
  {
    "slug": "wechat",
    "name": "微信网页版 / 公众号",
    "category": "social",
    "src": "/brand-icons/wechat.svg",
    "defaultUrl": "https://mp.weixin.qq.com",
    "accent": "#07C160",
    "keywords": [
      "wechat",
      "weixin",
      "微信",
      "公众号"
    ]
  },
  {
    "slug": "weibo",
    "name": "微博",
    "category": "social",
    "src": "/brand-icons/weibo.svg",
    "defaultUrl": "https://weibo.com",
    "accent": "#E6162D",
    "keywords": [
      "weibo",
      "微博",
      "热搜",
      "社交"
    ]
  },
  {
    "slug": "zhihu",
    "name": "知乎",
    "category": "social",
    "src": "/brand-icons/zhihu.svg",
    "defaultUrl": "https://www.zhihu.com",
    "accent": "#0066FF",
    "keywords": [
      "zhihu",
      "知乎",
      "问答"
    ]
  },
  {
    "slug": "xiaohongshu",
    "name": "小红书",
    "category": "social",
    "src": "/brand-icons/xiaohongshu.svg",
    "defaultUrl": "https://www.xiaohongshu.com",
    "accent": "#FF2442",
    "keywords": [
      "xiaohongshu",
      "xhs",
      "小红书",
      "种草"
    ]
  },
  {
    "slug": "douyin",
    "name": "抖音",
    "category": "social",
    "src": "/brand-icons/douyin.svg",
    "defaultUrl": "https://www.douyin.com",
    "accent": "#111827",
    "keywords": [
      "douyin",
      "tiktok",
      "抖音",
      "短视频"
    ]
  },
  {
    "slug": "douban",
    "name": "豆瓣",
    "category": "social",
    "src": "/brand-icons/douban.svg",
    "defaultUrl": "https://www.douban.com",
    "accent": "#007722",
    "keywords": [
      "douban",
      "豆瓣",
      "电影",
      "书影音"
    ]
  },
  {
    "slug": "netease-music",
    "name": "网易云音乐",
    "category": "social",
    "src": "/brand-icons/netease-music.svg",
    "defaultUrl": "https://music.163.com",
    "accent": "#C20C0C",
    "keywords": [
      "netease",
      "music.163",
      "网易云",
      "音乐"
    ]
  },
  {
    "slug": "spotify",
    "name": "Spotify",
    "category": "social",
    "src": "/brand-icons/spotify.svg",
    "defaultUrl": "https://open.spotify.com",
    "accent": "#1DB954",
    "keywords": [
      "spotify",
      "音乐",
      "播客"
    ]
  },
  {
    "slug": "netflix",
    "name": "Netflix",
    "category": "social",
    "src": "/brand-icons/netflix.svg",
    "defaultUrl": "https://www.netflix.com",
    "accent": "#E50914",
    "keywords": [
      "netflix",
      "奈飞",
      "美剧",
      "流媒体"
    ]
  },
  {
    "slug": "twitch",
    "name": "Twitch",
    "category": "social",
    "src": "/brand-icons/twitch.svg",
    "defaultUrl": "https://www.twitch.tv",
    "accent": "#9146FF",
    "keywords": [
      "twitch",
      "直播",
      "游戏"
    ]
  },
  {
    "slug": "steam",
    "name": "Steam",
    "category": "social",
    "src": "/brand-icons/steam.svg",
    "defaultUrl": "https://store.steampowered.com",
    "accent": "#1B2838",
    "keywords": [
      "steam",
      "游戏",
      "商店"
    ]
  },
  {
    "slug": "google",
    "name": "Google",
    "category": "social",
    "src": "/brand-icons/google.svg",
    "defaultUrl": "https://www.google.com",
    "accent": "#4285F4",
    "keywords": [
      "google",
      "谷歌",
      "搜索"
    ]
  },
  {
    "slug": "baidu",
    "name": "百度",
    "category": "social",
    "src": "/brand-icons/baidu.svg",
    "defaultUrl": "https://www.baidu.com",
    "accent": "#2932E1",
    "keywords": [
      "baidu",
      "百度",
      "搜索"
    ]
  },
  {
    "slug": "taobao",
    "name": "淘宝",
    "category": "social",
    "src": "/brand-icons/taobao.svg",
    "defaultUrl": "https://www.taobao.com",
    "accent": "#FF5000",
    "keywords": [
      "taobao",
      "tmall",
      "淘宝",
      "天猫",
      "购物"
    ]
  },
  {
    "slug": "jd",
    "name": "京东",
    "category": "social",
    "src": "/brand-icons/jd.ico",
    "defaultUrl": "https://www.jd.com",
    "accent": "#E1251B",
    "keywords": [
      "jd.com",
      "jd",
      "京东",
      "购物"
    ]
  },
  {
    "slug": "chrome",
    "name": "Chrome 应用商店",
    "category": "social",
    "src": "/brand-icons/chrome.svg",
    "defaultUrl": "https://chromewebstore.google.com",
    "accent": "#4285F4",
    "keywords": [
      "chrome",
      "浏览器",
      "扩展商店"
    ]
  }
];

const BRAND_ICON_BY_SLUG = Object.create(null);
const BRAND_SEARCH_HAYSTACK = Object.create(null);
const BRAND_DEFAULT_HOSTS = [];
const BRAND_DEFAULT_HOST_MAP = Object.create(null);

function extractSimpleHostAndPort(raw) {
  const m = /https?:\/\/([^/?#\s]+)/i.exec(String(raw || ""));
  if (!m) return { host: "", port: "" };
  let auth = m[1].toLowerCase();
  const atIdx = auth.lastIndexOf("@");
  if (atIdx !== -1) auth = auth.slice(atIdx + 1);
  if (auth.startsWith("[")) {
    const close = auth.indexOf("]");
    if (close === -1) return { host: auth, port: "" };
    const port = auth.slice(close + 1).replace(/^:/, "");
    return { host: auth.slice(1, close), port: port };
  }
  const colonIdx = auth.indexOf(":");
  if (colonIdx === -1) return { host: auth.replace(/^www\./, ""), port: "" };
  return {
    host: auth.slice(0, colonIdx).replace(/^www\./, ""),
    port: auth.slice(colonIdx + 1),
  };
}

for (let i = 0; i < BRAND_ICONS.length; i++) {
  const item = BRAND_ICONS[i];
  BRAND_ICON_BY_SLUG[item.slug] = item;
  BRAND_SEARCH_HAYSTACK[item.slug] = (
    item.name +
    "\n" +
    item.slug +
    "\n" +
    item.defaultUrl +
    "\n" +
    item.keywords.join("\n")
  ).toLowerCase();
  const hp = extractSimpleHostAndPort(item.defaultUrl);
  if (
    hp.host &&
    hp.host !== "localhost" &&
    !/^\d+\./.test(hp.host) &&
    !BRAND_DEFAULT_HOST_MAP[hp.host]
  ) {
    BRAND_DEFAULT_HOST_MAP[hp.host] = item;
    BRAND_DEFAULT_HOSTS.push({ host: hp.host, icon: item });
  }
}

const CJK_CHAR_RE = /[\u4e00-\u9fa5]/;

const GENERIC_AUTO_MATCH_STOPWORDS = {
  ai: true,
  nas: true,
  proxy: true,
  panel: true,
  vpn: true,
  dns: true,
  ssl: true,
  git: true,
  bt: true,
  pt: true,
  llm: true,
  rag: true,
  agent: true,
  photo: true,
  webdav: true,
  "反代": true,
  "代理": true,
  "面板": true,
  "网盘": true,
  "私有云": true,
  "下载": true,
  "监控": true,
  "购物": true,
  "浏览器": true,
  "影音": true,
  "媒体库": true,
  "相册": true,
  "照片": true,
  "笔记": true,
  "代码": true,
  "开源": true,
  "容器": true,
  "镜像": true,
  "大模型": true,
};

function getBrandIconBySlug(slug) {
  const key = String(slug || "").trim().toLowerCase();
  return key ? BRAND_ICON_BY_SLUG[key] || null : null;
}

function searchBrandIcons(query, category) {
  const q = String(query || "").trim().toLowerCase();
  const cat = category || "all";
  const out = [];
  for (let i = 0; i < BRAND_ICONS.length; i++) {
    const item = BRAND_ICONS[i];
    if (cat !== "all" && item.category !== cat) continue;
    if (!q || (BRAND_SEARCH_HAYSTACK[item.slug] || "").indexOf(q) !== -1) {
      out.push(item);
    }
  }
  return out;
}

function matchBrandIcon(urlOrQuery) {
  const lower = String(urlOrQuery || "").trim().toLowerCase();
  if (!lower) return null;

  const hp = extractSimpleHostAndPort(lower);
  const host = hp.host;
  const port = hp.port;

  if (host) {
    if (BRAND_DEFAULT_HOST_MAP[host]) {
      return BRAND_DEFAULT_HOST_MAP[host];
    }
    for (let i = 0; i < BRAND_DEFAULT_HOSTS.length; i++) {
      const entry = BRAND_DEFAULT_HOSTS[i];
      if (host.endsWith("." + entry.host)) {
        return entry.icon;
      }
    }
  }

  const rawTokens = lower.split(/[^a-z0-9\u4e00-\u9fa5]+/).filter(Boolean);
  const wordTokenSet = Object.create(null);
  for (let i = 0; i < rawTokens.length; i++) wordTokenSet[rawTokens[i]] = true;

  const hostLabelSet = Object.create(null);
  if (host) {
    const labels = host.split(".").filter(Boolean);
    for (let i = 0; i < labels.length; i++) hostLabelSet[labels[i]] = true;
  }

  let bestIcon = null;
  let bestScore = 0;

  for (let idx = 0; idx < BRAND_ICONS.length; idx++) {
    const icon = BRAND_ICONS[idx];
    let iconScore = 0;
    let signalHits = 0;

    if (
      hostLabelSet[icon.slug] ||
      wordTokenSet[icon.slug] ||
      (icon.slug.indexOf("-") !== -1 && lower.indexOf(icon.slug) !== -1)
    ) {
      iconScore = 92;
      signalHits++;
    }

    for (let i = 0; i < icon.keywords.length; i++) {
      const kw = String(icon.keywords[i] || "").toLowerCase().trim();
      if (!kw || GENERIC_AUTO_MATCH_STOPWORDS[kw]) continue;
      if (kw === icon.slug && signalHits > 0) continue;

      const baseWeight = i === 0 ? 82 : Math.max(50, 72 - i * 4);

      if (/^\d+$/.test(kw)) {
        if (
          port &&
          port === kw &&
          kw !== "80" &&
          kw !== "443" &&
          kw !== "8080" &&
          kw !== "3000"
        ) {
          iconScore = Math.max(iconScore, 86);
          signalHits++;
        }
        continue;
      }

      if (CJK_CHAR_RE.test(kw)) {
        if (lower.indexOf(kw) !== -1) {
          iconScore = Math.max(iconScore, baseWeight);
          signalHits++;
        }
        continue;
      }

      if (kw.indexOf(".") !== -1) {
        if (host === kw || (host && host.endsWith("." + kw))) {
          iconScore = Math.max(iconScore, 95);
          signalHits++;
        }
        continue;
      }

      if (kw.length <= 3) {
        if (hostLabelSet[kw]) {
          iconScore = Math.max(iconScore, baseWeight + 4);
          signalHits++;
        } else if (wordTokenSet[kw]) {
          iconScore = Math.max(iconScore, baseWeight);
          signalHits++;
        }
        continue;
      }

      if (hostLabelSet[kw] || wordTokenSet[kw]) {
        iconScore = Math.max(iconScore, baseWeight + 4);
        signalHits++;
        continue;
      }

      for (let t = 0; t < rawTokens.length; t++) {
        const tok = rawTokens[t];
        if (tok.length >= kw.length && (tok.startsWith(kw) || tok.endsWith(kw))) {
          iconScore = Math.max(iconScore, baseWeight - 6);
          signalHits++;
          break;
        }
      }
    }

    if (signalHits >= 2) {
      iconScore += 10;
    }

    if (iconScore > bestScore) {
      bestScore = iconScore;
      bestIcon = icon;
    }
  }

  return bestIcon;
}

module.exports = {
  BRAND_ICON_CATEGORIES,
  BRAND_ICONS,
  getBrandIconBySlug,
  searchBrandIcons,
  matchBrandIcon,
};
