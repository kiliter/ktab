export interface BrandIconDef {
  slug: string;
  name: string;
  src: string;
  accent: string;
  keywords: string[];
}

export const BRAND_ICONS: BrandIconDef[] = [
  {
    slug: 'github',
    name: 'GitHub',
    src: '/brand-icons/github.svg',
    accent: '#181717',
    keywords: ['github.com', 'github', 'git'],
  },
  {
    slug: 'chatgpt',
    name: 'ChatGPT',
    src: '/brand-icons/chatgpt.svg',
    accent: '#10A37F',
    keywords: ['chatgpt.com', 'openai.com', 'chatgpt', 'openai'],
  },
  {
    slug: 'claude',
    name: 'Claude',
    src: '/brand-icons/claude.svg',
    accent: '#D97757',
    keywords: ['claude.ai', 'anthropic.com', 'claude'],
  },
  {
    slug: 'figma',
    name: 'Figma',
    src: '/brand-icons/figma.svg',
    accent: '#A259FF',
    keywords: ['figma.com', 'figma'],
  },
  {
    slug: 'linear',
    name: 'Linear',
    src: '/brand-icons/linear.svg',
    accent: '#5E6AD2',
    keywords: ['linear.app', 'linear'],
  },
  {
    slug: 'notion',
    name: 'Notion',
    src: '/brand-icons/notion.svg',
    accent: '#334155',
    keywords: ['notion.so', 'notion.site', 'notion'],
  },
  {
    slug: 'vercel',
    name: 'Vercel',
    src: '/brand-icons/vercel.svg',
    accent: '#0F172A',
    keywords: ['vercel.com', 'vercel.app', 'vercel'],
  },
  {
    slug: 'cloudflare',
    name: 'Cloudflare',
    src: '/brand-icons/cloudflare.svg',
    accent: '#F38020',
    keywords: ['cloudflare.com', 'dash.cloudflare.com', 'cloudflare', 'workers'],
  },
  {
    slug: 'gitlab',
    name: 'GitLab',
    src: '/brand-icons/gitlab.svg',
    accent: '#FC6D26',
    keywords: ['gitlab', 'git.corp', 'code.internal'],
  },
  {
    slug: 'docker',
    name: 'Docker',
    src: '/brand-icons/docker.svg',
    accent: '#0EA5E9',
    keywords: ['docker', 'hub.docker.com'],
  },
  {
    slug: 'portainer',
    name: 'Portainer',
    src: '/brand-icons/portainer.svg',
    accent: '#13BEF9',
    keywords: ['portainer', '9000'],
  },
  {
    slug: 'kubernetes',
    name: 'Kubernetes',
    src: '/brand-icons/kubernetes.svg',
    accent: '#326CE5',
    keywords: ['k8s', 'kubernetes', 'npl', '无纸化'],
  },
  {
    slug: 'jira',
    name: 'Jira',
    src: '/brand-icons/jira.svg',
    accent: '#2684FF',
    keywords: ['jira', 'rzbd', '人证'],
  },
  {
    slug: 'confluence',
    name: 'Confluence',
    src: '/brand-icons/confluence.svg',
    accent: '#2684FF',
    keywords: ['confluence', 'oa', 'wiki', '审批'],
  },
  {
    slug: 'grafana',
    name: 'Grafana',
    src: '/brand-icons/grafana.svg',
    accent: '#F59E0B',
    keywords: ['grafana', 'monitor', 'prometheus', '监控'],
  },
  {
    slug: 'synology',
    name: 'Synology NAS',
    src: '/brand-icons/synology.svg',
    accent: '#2563EB',
    keywords: ['nas', 'synology', 'dsm', '192.168'],
  },
  {
    slug: 'lucky',
    name: 'Lucky',
    src: '/brand-icons/lucky.png',
    accent: '#06B6D4',
    keywords: ['lucky', 'proxy', '16601', '反代'],
  },
  {
    slug: 'pocketbase',
    name: 'PocketBase',
    src: '/brand-icons/pocketbase.svg',
    accent: '#0D9488',
    keywords: ['pocketbase', '8090', 'pb', 'ktab'],
  },
  {
    slug: 'jenkins',
    name: 'Jenkins',
    src: '/brand-icons/jenkins.svg',
    accent: '#D33833',
    keywords: ['jenkins', 'ci', 'build', '发版'],
  },
  {
    slug: 'feishu',
    name: '飞书',
    src: '/brand-icons/feishu.svg',
    accent: '#00D6B9',
    keywords: ['feishu.cn', 'larksuite', '飞书'],
  },
  {
    slug: 'bilibili',
    name: 'Bilibili',
    src: '/brand-icons/bilibili.svg',
    accent: '#FB7299',
    keywords: ['bilibili.com', 'b23.tv', 'b站'],
  },
  {
    slug: 'youtube',
    name: 'YouTube',
    src: '/brand-icons/youtube.svg',
    accent: '#FF0000',
    keywords: ['youtube.com', 'youtu.be', 'youtube'],
  },
  {
    slug: 'dribbble',
    name: 'Dribbble',
    src: '/brand-icons/dribbble.svg',
    accent: '#EA4C89',
    keywords: ['dribbble.com', 'dribbble'],
  },
  {
    slug: 'excalidraw',
    name: 'Excalidraw',
    src: '/brand-icons/excalidraw.svg',
    accent: '#6965DB',
    keywords: ['excalidraw.com', 'excalidraw', 'draw'],
  },
  {
    slug: 'raycast',
    name: 'Raycast',
    src: '/brand-icons/raycast.png',
    accent: '#FF6363',
    keywords: ['raycast.com', 'raycast'],
  },
  {
    slug: 'google',
    name: 'Google',
    src: '/brand-icons/google.svg',
    accent: '#4285F4',
    keywords: ['google.com', 'google'],
  },
  {
    slug: 'baidu',
    name: '百度',
    src: '/brand-icons/baidu.svg',
    accent: '#2932E1',
    keywords: ['baidu.com', 'baidu', '百度'],
  },
  {
    slug: 'vscode',
    name: 'VS Code',
    src: '/brand-icons/vscode.svg',
    accent: '#007ACC',
    keywords: ['vscode', 'code.visualstudio.com'],
  },
  {
    slug: 'nginx',
    name: 'Nginx',
    src: '/brand-icons/nginx.svg',
    accent: '#009639',
    keywords: ['nginx', 'gateway'],
  },
  {
    slug: 'redis',
    name: 'Redis',
    src: '/brand-icons/redis.svg',
    accent: '#DC382D',
    keywords: ['redis', 'cache'],
  },
  {
    slug: 'spotify',
    name: 'Spotify',
    src: '/brand-icons/spotify.svg',
    accent: '#1DB954',
    keywords: ['spotify', 'music'],
  },
  {
    slug: 'slack',
    name: 'Slack',
    src: '/brand-icons/slack.svg',
    accent: '#4A154B',
    keywords: ['slack'],
  },
  {
    slug: 'chrome',
    name: 'Chrome',
    src: '/brand-icons/chrome.svg',
    accent: '#4285F4',
    keywords: ['chrome'],
  },
];

export function matchBrandIcon(urlOrQuery: string): BrandIconDef | null {
  const lower = urlOrQuery.toLowerCase();
  for (const icon of BRAND_ICONS) {
    if (icon.keywords.some((kw) => lower.includes(kw))) {
      return icon;
    }
  }
  return null;
}

export function getBrandIconBySlug(slug: string): BrandIconDef | undefined {
  return BRAND_ICONS.find((i) => i.slug === slug);
}
