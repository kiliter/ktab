const IPV4_HOST_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * 判断主机名是否为纯 IPv4/IPv6 字面量（W3C WebAuthn 规范严禁纯 IP 作为 RP ID）。
 */
export function isBareIpHostname(hostname: string): boolean {
  const clean = hostname.trim().replace(/^\[|\]$/g, '');
  if (!clean) return false;
  return IPV4_HOST_RE.test(clean) || clean.includes(':');
}

export interface WebAuthnDomainCheckParams {
  hostname: string;
  port?: string;
  protocol?: string;
  rpId?: string;
}

/**
 * 校验当前访问域名与服务端下发的 WebAuthn RP ID 是否兼容；不兼容时返回明确的中文修复提示。
 */
export function getWebAuthnDomainError(
  params: WebAuthnDomainCheckParams
): string | null {
  const cleanHost = params.hostname.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!cleanHost) return null;

  if (isBareIpHostname(cleanHost)) {
    const portSuffix = params.port ? `:${params.port}` : '';
    if (cleanHost === '127.0.0.1' || cleanHost === '::1') {
      const proto = params.protocol === 'https:' ? 'https:' : 'http:';
      return `通行密钥不支持纯 IP 地址（${cleanHost}），请改用 ${proto}//localhost${portSuffix} 访问`;
    }
    return `通行密钥不支持纯 IP 地址（${cleanHost}），请通过 HTTPS 域名访问或使用密码登录`;
  }

  const cleanRp = params.rpId?.trim().toLowerCase();
  if (cleanRp && cleanHost !== cleanRp && !cleanHost.endsWith(`.${cleanRp}`)) {
    return `当前访问域名（${cleanHost}）与服务端通行密钥域名（${cleanRp}）不一致，请统一访问域名或检查服务端 KTAB_RP_ID 配置`;
  }

  return null;
}

/**
 * 将浏览器原生 WebAuthn DOMException（如 SecurityError: This is an invalid domain.）转换为直观的中文诊断提示。
 */
export function formatWebAuthnBrowserError(
  err: unknown,
  context: {
    action: 'register' | 'login';
    hostname?: string;
    port?: string;
    protocol?: string;
    rpId?: string;
  }
): string {
  const errName =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const errMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';

  if (errName === 'NotAllowedError' || errName === 'AbortError') {
    return context.action === 'register'
      ? '已取消浏览器 Passkey 授权'
      : '已取消浏览器 Passkey 验证';
  }

  if (errName === 'InvalidStateError' && context.action === 'register') {
    return '当前认证器已绑定过此账号的通行密钥';
  }

  if (
    errName === 'SecurityError' ||
    /invalid domain|relying party|effective domain/i.test(errMessage)
  ) {
    const domainDiag = getWebAuthnDomainError({
      hostname: context.hostname ?? '',
      port: context.port,
      protocol: context.protocol,
      rpId: context.rpId,
    });
    if (domainDiag) return domainDiag;

    const hostLabel = context.hostname?.trim() || '当前站点';
    const rpLabel = context.rpId?.trim() || 'KTAB_RP_ID';
    return `当前访问域名（${hostLabel}）无法使用通行密钥（RP ID: ${rpLabel}），请使用 localhost 或已配置 HTTPS 的正式域名访问`;
  }

  if (errMessage) return errMessage;
  return context.action === 'register'
    ? '浏览器 WebAuthn 创建凭证失败'
    : '浏览器 Passkey 验证失败';
}
