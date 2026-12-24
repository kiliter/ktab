import { ktabRequestJson } from '../api/ktabHttpClient.ts';

export interface AgentTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  created: string;
  lastUsedAt: string;
  lastUsedIp: string;
  expiresAtMs: number;
  expired: boolean;
}

export interface CreatedAgentTokenResult {
  /** 仅在创建成功时一次性返回的明文令牌（ktab_pat_...） */
  token: string;
  item: AgentTokenItem;
}

/**
 * 获取当前登录用户名下的全部 Agent 访问令牌元数据（不含明文与哈希）
 */
export async function fetchAgentTokens(
  serverUrl: string,
  token: string
): Promise<AgentTokenItem[]> {
  const data = await ktabRequestJson<{ tokens?: AgentTokenItem[] }>(
    serverUrl,
    '/api/ktab/auth/agent-tokens',
    '获取 Agent 访问令牌列表失败',
    { method: 'GET', token }
  );
  return Array.isArray(data.tokens) ? data.tokens : [];
}

/**
 * 为当前登录用户签发一枚新的 Agent 访问令牌（一次性返回明文）
 */
export async function createAgentToken(
  serverUrl: string,
  token: string,
  input: { name?: string; expiresInDays?: number }
): Promise<CreatedAgentTokenResult> {
  return ktabRequestJson<CreatedAgentTokenResult>(
    serverUrl,
    '/api/ktab/auth/agent-tokens',
    '生成 Agent 访问令牌失败',
    {
      method: 'POST',
      token,
      body: input,
    }
  );
}

/**
 * 吊销当前登录用户名下指定的 Agent 访问令牌
 */
export async function revokeAgentToken(
  serverUrl: string,
  token: string,
  tokenId: string
): Promise<void> {
  await ktabRequestJson<{ revoked?: boolean }>(
    serverUrl,
    `/api/ktab/auth/agent-tokens/${encodeURIComponent(tokenId)}`,
    '吊销 Agent 访问令牌失败',
    {
      method: 'DELETE',
      token,
    }
  );
}
