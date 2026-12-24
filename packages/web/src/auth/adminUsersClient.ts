import { ktabRequestJson } from '../api/ktabHttpClient';

export interface AdminUserItem {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  totp_enabled: boolean;
  created: string;
}

/**
 * Admin-only: fetches all accounts in the system.
 */
export async function fetchAdminUsers(
  serverUrl: string,
  token: string
): Promise<AdminUserItem[]> {
  const data = await ktabRequestJson<{ users?: AdminUserItem[] }>(
    serverUrl,
    '/api/ktab/admin/users',
    '获取账号列表失败',
    { method: 'GET', token }
  );
  return Array.isArray(data.users) ? data.users : [];
}

/**
 * Admin-only: creates a new user account (public self-registration is disabled).
 */
export async function createAdminUser(
  serverUrl: string,
  token: string,
  input: { email: string; password: string; name?: string; role: 'admin' | 'member' }
): Promise<AdminUserItem> {
  const data = await ktabRequestJson<{ user: AdminUserItem }>(
    serverUrl,
    '/api/ktab/admin/users',
    '创建账号失败',
    {
      method: 'POST',
      token,
      body: input,
    }
  );
  return data.user;
}

/**
 * Admin-only: deletes another user account.
 */
export async function deleteAdminUser(
  serverUrl: string,
  token: string,
  userId: string
): Promise<void> {
  await ktabRequestJson<{ deleted?: boolean }>(
    serverUrl,
    `/api/ktab/admin/users/${encodeURIComponent(userId)}`,
    '删除账号失败',
    {
      method: 'DELETE',
      token,
    }
  );
}
