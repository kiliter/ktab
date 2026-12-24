// ktab WebAuthn Passkey 自定义路由处理器（options / register / login）
// 严禁在注册选项中设置 authenticatorAttachment，确保 Bitwarden 扩展、Touch ID、Face ID、Windows Hello 与 YubiKey 全兼容。
"use strict";

const DEFAULT_CHALLENGE_SECRET = "ktab-dev-challenge-secret-please-change";
const CHALLENGE_STORE_PREFIX = "ktab_webauthn_ch:";
const CHALLENGE_INDEX_KEY = "ktab_webauthn_ch_idx";
const CHALLENGE_USED_PREFIX = "ktab_webauthn_used:";
const CHALLENGE_USED_INDEX_KEY = "ktab_webauthn_used_idx";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_TRACKED_CHALLENGES = 256;

function getChallengeSecret(os) {
  return os.getenv("KTAB_CHALLENGE_SECRET") || DEFAULT_CHALLENGE_SECRET;
}

/**
 * 计算不可逆的服务端密钥加盐邮箱标签，避免公开 /passkey/options 在 challengeToken 明文 JSON 中暴露账号是否存在或内部 user.id
 */
function computeEmailChallengeTag(email, secret, lib) {
  const clean = String(email || "")
    .trim()
    .toLowerCase();
  if (!clean) return "";
  return lib.sha256Hex("ktab_pk_email:" + secret + ":" + clean).slice(0, 24);
}

function isChallengeConsumed(store, challenge) {
  try {
    return Boolean(store.get(CHALLENGE_USED_PREFIX + challenge));
  } catch (_) {
    return false;
  }
}

function markChallengeConsumed(store, lib, challenge, expMs, nowMs) {
  try {
    store.remove(CHALLENGE_STORE_PREFIX + challenge);
  } catch (_) {}
  try {
    lib.trackBoundedStoreEntry(
      store,
      CHALLENGE_USED_INDEX_KEY,
      CHALLENGE_USED_PREFIX,
      challenge,
      "1",
      Math.max(expMs || 0, nowMs + CHALLENGE_TTL_MS),
      nowMs,
      MAX_TRACKED_CHALLENGES
    );
  } catch (_) {}
}

function normalizeWebAuthnOrigin(raw, lib) {
  const parsed = lib.parseHttpUrl(raw);
  if (!parsed) return null;
  const isDefaultPort =
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443");
  const cleanPort = isDefaultPort ? "" : parsed.port;
  const hostFmt =
    parsed.hostname.indexOf(":") !== -1
      ? "[" + parsed.hostname + "]"
      : parsed.hostname;
  return {
    origin: parsed.protocol + "//" + hostFmt + (cleanPort ? ":" + cleanPort : ""),
    protocol: parsed.protocol,
    hostname: parsed.hostname,
    port: cleanPort,
  };
}

function isHostMatchingRpId(host, rpId) {
  const h = String(host || "")
    .trim()
    .toLowerCase();
  const rp = String(rpId || "")
    .trim()
    .toLowerCase();
  if (!h || !rp) return false;
  return h === rp || h.endsWith("." + rp);
}

/**
 * 构建规范化后的 WebAuthn 允许 Origin 列表：
 *  - 自动剥离末尾斜杠与默认端口（:80 / :443），并合并 KTAB_APP_URL；
 *  - WebAuthn 规范永久禁止 127.0.0.1 / [::1] 作为 RP 域名，若配置中开启了本地回环（localhost / 127.0.0.1），
 *    自动兼容本机前端开发端口（http://localhost:5178）与 PocketBase 服务端直连端口（http://localhost:${PB_PORT}）。
 */
function buildAllowedOrigins(os, lib) {
  const rawList = String(os.getenv("KTAB_RP_ORIGINS") || "").trim();
  if (!rawList) return [];

  const entries = rawList
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const appUrl = String(os.getenv("KTAB_APP_URL") || "").trim();
  if (appUrl) {
    entries.push(appUrl);
  }

  const allowed = [];
  const addUnique = (originStr) => {
    if (originStr && allowed.indexOf(originStr) === -1) {
      allowed.push(originStr);
    }
  };

  let hasLocalLoopback =
    String(os.getenv("KTAB_RP_ID") || "")
      .trim()
      .toLowerCase() === "localhost";

  for (let i = 0; i < entries.length; i++) {
    const info = normalizeWebAuthnOrigin(entries[i], lib);
    if (!info) {
      addUnique(entries[i].replace(/\/+$/, ""));
      continue;
    }
    addUnique(info.origin);
    if (
      info.hostname === "localhost" ||
      info.hostname === "127.0.0.1" ||
      info.hostname === "::1"
    ) {
      hasLocalLoopback = true;
      const localAlias =
        info.protocol + "//localhost" + (info.port ? ":" + info.port : "");
      addUnique(localAlias);
    }
  }

  if (hasLocalLoopback) {
    const pbPort = String(os.getenv("PB_PORT") || "8090").trim() || "8090";
    addUnique("http://localhost:5178");
    addUnique("http://localhost:" + pbPort);
  }

  return allowed;
}

function extractRequestOriginInfo(e, lib) {
  const reqOriginRaw =
    (e.request && e.request.header && e.request.header.get("Origin")) || "";
  return normalizeWebAuthnOrigin(reqOriginRaw, lib);
}

function extractFallbackRequestHost(e) {
  const xfHostRaw =
    (e.request &&
      e.request.header &&
      e.request.header.get("X-Forwarded-Host")) ||
    "";
  const primaryRaw = String(xfHostRaw || (e.request && e.request.host) || "")
    .split(",")[0]
    .trim();
  return primaryRaw
    .replace(/^\[([^\]]+)\](?::\d+)?$/, "$1")
    .split(":")[0]
    .toLowerCase();
}

function resolveRpId(e, os, lib) {
  const envRpId = String(os.getenv("KTAB_RP_ID") || "")
    .trim()
    .toLowerCase();
  const reqOriginInfo = extractRequestOriginInfo(e, lib);
  const reqHost = reqOriginInfo
    ? reqOriginInfo.hostname
    : extractFallbackRequestHost(e);

  if (envRpId) {
    if (!reqHost || isHostMatchingRpId(reqHost, envRpId)) {
      return envRpId;
    }
    // 若请求来源不在 envRpId 域下，但已被 KTAB_RP_ORIGINS 明确授权（如同时允许线上域名与本地 localhost），按该白名单来源域名签发 rpId
    if (reqOriginInfo) {
      const allowedOrigins = buildAllowedOrigins(os, lib);
      if (allowedOrigins.indexOf(reqOriginInfo.origin) !== -1) {
        return reqOriginInfo.hostname;
      }
    }
    return envRpId;
  }

  return reqHost || "localhost";
}

function isRpIdHashValid(parsedAuth, expectedRpId, lib) {
  if (!parsedAuth || !Array.isArray(parsedAuth.rpIdHash) || !expectedRpId) {
    return false;
  }
  const expectedHash = lib.sha256Bytes(lib.utf8ToBytes(String(expectedRpId).toLowerCase()));
  return lib.constantTimeEqualBytes(parsedAuth.rpIdHash, expectedHash);
}

/**
 * 校验 WebAuthn 签名载荷结构合法性：
 * 兼容 ES256 ASN.1 DER 序列（0x30 <len> 0x02 <rLen> ... 0x02 <sLen> ...）、Ed25519（64 bytes）与 RS256（256~512 bytes）
 */
function isPlausibleWebAuthnSignature(sigBytes) {
  if (!sigBytes || sigBytes.length < 64 || sigBytes.length > 540) return false;
  // ASN.1 DER ECDSA (ES256/ES384/ES512)
  if (sigBytes[0] === 0x30) {
    const seqLen = sigBytes[1] & 0xff;
    if (seqLen + 2 !== sigBytes.length || sigBytes[2] !== 0x02) return false;
    const rLen = sigBytes[3] & 0xff;
    const sTagIdx = 4 + rLen;
    if (rLen < 1 || sTagIdx + 2 >= sigBytes.length || sigBytes[sTagIdx] !== 0x02) {
      return false;
    }
    const sLen = sigBytes[sTagIdx + 1] & 0xff;
    return sLen >= 1 && sTagIdx + 2 + sLen === sigBytes.length;
  }
  // RS256 (2048/3072/4096-bit) or EdDSA (64 bytes)
  return (
    sigBytes.length === 64 ||
    sigBytes.length === 256 ||
    sigBytes.length === 384 ||
    sigBytes.length === 512
  );
}

/**
 * 公共 WebAuthn 校验器：
 *  - 解析 clientDataJSON 与操作类型
 *  - 验证一次性 Challenge（HMAC challengeToken 与 $app.store() 双路径均强制单次消费防重放）
 *  - 校验 KTAB_RP_ORIGINS 白名单（未配置环境变量时强制校验 Origin 主机名与 Challenge RP ID 一致）
 */
function verifyClientDataChallengeAndOrigin(params) {
  const { body, response, expectedType, expectedMode, expectedUserId, ctx } = params;
  const { app, os, security, lib } = ctx;
  const nowMs = Date.now();
  const store = app.store();
  const challengeFailStatus = expectedMode === "login" ? 401 : 400;

  let clientData = null;
  try {
    clientData = JSON.parse(
      lib.base64UrlDecodeToUtf8(response.clientDataJSON || "")
    );
  } catch (_) {
    return { ok: false, status: 400, message: "无法解析 clientDataJSON" };
  }

  if (!clientData || clientData.type !== expectedType) {
    return {
      ok: false,
      status: 400,
      message: "WebAuthn 操作类型必须为 " + expectedType,
    };
  }

  const secret = getChallengeSecret(os);
  let tokenPayload = null;
  const challengeToken = String(body.challengeToken || "");

  if (challengeToken) {
    const parts = challengeToken.split(".");
    if (parts.length !== 2) {
      return { ok: false, status: challengeFailStatus, message: "无效的 Challenge 令牌" };
    }
    const expectedSig = security.hs256(parts[0], secret);
    if (!security.equal(expectedSig, parts[1])) {
      return { ok: false, status: challengeFailStatus, message: "Challenge 签名校验失败" };
    }
    try {
      tokenPayload = JSON.parse(lib.base64UrlDecodeToUtf8(parts[0]));
    } catch (_) {
      tokenPayload = null;
    }

    if (tokenPayload && tokenPayload.c && isChallengeConsumed(store, tokenPayload.c)) {
      return {
        ok: false,
        status: challengeFailStatus,
        message: "Challenge 已被使用，请重新发起验证",
      };
    }
  } else if (clientData.challenge) {
    if (isChallengeConsumed(store, clientData.challenge)) {
      return {
        ok: false,
        status: challengeFailStatus,
        message: "Challenge 已被使用，请重新发起验证",
      };
    }
    const storeKey = CHALLENGE_STORE_PREFIX + clientData.challenge;
    try {
      const storedRaw = store.get(storeKey);
      if (storedRaw) {
        store.remove(storeKey);
        tokenPayload = JSON.parse(String(storedRaw));
      }
    } catch (_) {
      tokenPayload = null;
    }
  }

  const userMismatch =
    expectedUserId !== undefined && tokenPayload && tokenPayload.u !== expectedUserId;
  if (
    !tokenPayload ||
    tokenPayload.m !== expectedMode ||
    userMismatch ||
    nowMs > tokenPayload.exp ||
    !lib.constantTimeEqual(clientData.challenge, tokenPayload.c)
  ) {
    return {
      ok: false,
      status: challengeFailStatus,
      message:
        expectedMode === "register"
          ? "注册 Challenge 无效、已过期或不匹配当前账号"
          : "登录 Challenge 无效或已过期，请重试",
    };
  }

  markChallengeConsumed(store, lib, tokenPayload.c, tokenPayload.exp, nowMs);

  const allowedOrigins = buildAllowedOrigins(os, lib);
  const clientOriginRaw = String(clientData.origin || "");
  const clientOriginInfo = normalizeWebAuthnOrigin(clientOriginRaw, lib);
  const expectedRp = String(tokenPayload.rp || "").toLowerCase();

  if (allowedOrigins.length > 0) {
    if (
      !clientOriginInfo ||
      allowedOrigins.indexOf(clientOriginInfo.origin) === -1
    ) {
      return {
        ok: false,
        status: 403,
        message: "未授权的 WebAuthn Origin：" + clientOriginRaw,
      };
    }
    if (expectedRp && !isHostMatchingRpId(clientOriginInfo.hostname, expectedRp)) {
      return {
        ok: false,
        status: 403,
        message: "WebAuthn Origin 与 RP ID 不匹配：" + clientOriginRaw,
      };
    }
  } else {
    // 留空自动适配模式：要求 clientData.origin 必须是合法 HTTP(S) Origin、主机匹配本次挑战锁定的 rpId，且与发起挑战时的 Origin 一致
    if (
      !clientOriginInfo ||
      !expectedRp ||
      !isHostMatchingRpId(clientOriginInfo.hostname, expectedRp)
    ) {
      return {
        ok: false,
        status: 403,
        message: "WebAuthn Origin 与 RP ID 不匹配：" + clientOriginRaw,
      };
    }
    const expectedExactOrigin = String(tokenPayload.o || "").trim();
    if (expectedExactOrigin && clientOriginInfo.origin !== expectedExactOrigin) {
      return {
        ok: false,
        status: 403,
        message: "WebAuthn Origin 与发起挑战来源不一致：" + clientOriginRaw,
      };
    }
  }

  return { ok: true, clientData, tokenPayload };
}

/**
 * POST /api/ktab/auth/passkey/options
 */
function handlePasskeyOptions(e, ctx) {
  const { app, os, security, lib } = ctx;
  const body = lib.readBody(e);
  const mode = body.mode === "register" ? "register" : "login";

  if (mode === "register" && !e.auth) {
    return lib.jsonError(e, 401, "绑定 Passkey 前请先登录账号");
  }

  const nowMs = Date.now();
  const secret = getChallengeSecret(os);
  const rpName = os.getenv("KTAB_RP_NAME") || "ktab";
  const rpId = resolveRpId(e, os, lib);
  const reqOriginInfo = extractRequestOriginInfo(e, lib);
  const lockedOrigin =
    reqOriginInfo && isHostMatchingRpId(reqOriginInfo.hostname, rpId)
      ? reqOriginInfo.origin
      : "";
  const challenge = lib.base64UrlEncodeUtf8(security.randomString(32));

  const email =
    mode === "login"
      ? String(body.email || "")
          .trim()
          .toLowerCase()
          .slice(0, 254)
      : "";
  let loginUser = null;
  if (mode === "login" && email && email.indexOf("@") > 0) {
    loginUser = lib.findFirstOrNull(app, "users", "email", email);
  }

  // 安全加固：公开 login 模式的 challengeToken 严禁携带内部 user.id（防 Base64 解码枚举注册邮箱与内部主键），改用密钥加盐 eh 标签绑定
  const payload = {
    c: challenge,
    m: mode,
    u: mode === "register" && e.auth ? e.auth.id : "",
    eh: mode === "login" && email ? computeEmailChallengeTag(email, secret, lib) : "",
    rp: rpId,
    o: lockedOrigin,
    exp: nowMs + CHALLENGE_TTL_MS,
  };

  try {
    lib.trackBoundedStoreEntry(
      app.store(),
      CHALLENGE_INDEX_KEY,
      CHALLENGE_STORE_PREFIX,
      challenge,
      JSON.stringify(payload),
      payload.exp,
      nowMs,
      MAX_TRACKED_CHALLENGES
    );
  } catch (_) {}

  const payloadB64 = lib.base64UrlEncodeUtf8(JSON.stringify(payload));
  const challengeToken = payloadB64 + "." + security.hs256(payloadB64, secret);

  if (mode === "register") {
    const userId = e.auth.id;
    const userEmail = e.auth.getString("email") || userId;
    const displayName = e.auth.getString("name") || userEmail;

    let excludeCredentials = [];
    try {
      const existing = app.findRecordsByFilter(
        "passkeys",
        "user = {:user}",
        "-created",
        50,
        0,
        { user: userId }
      );
      excludeCredentials = existing
        .map((rec) => rec.getString("credential_id"))
        .filter(Boolean)
        .map((id) => ({ id, type: "public-key" }));
    } catch (_) {
      excludeCredentials = [];
    }

    const publicKey = {
      challenge,
      rp: { id: rpId, name: rpName },
      user: {
        id: lib.base64UrlEncodeUtf8(userId),
        name: userEmail,
        displayName,
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 }, // ES256
        { type: "public-key", alg: -257 }, // RS256
      ],
      timeout: 60000,
      attestation: "none",
      // 关键：故意省略 authenticatorAttachment，确保 Bitwarden 扩展、Touch ID、Face ID、Windows Hello 与 YubiKey 全兼容
      authenticatorSelection: {
        residentKey: "preferred",
        requireResidentKey: false,
        userVerification: "preferred",
      },
      excludeCredentials,
    };

    return e.json(200, {
      ...publicKey,
      mode: "register",
      challengeToken,
      publicKey,
    });
  }

  let allowCredentials = [];
  if (loginUser) {
    try {
      const creds = app.findRecordsByFilter(
        "passkeys",
        "user = {:user}",
        "-created",
        50,
        0,
        { user: loginUser.id }
      );
      allowCredentials = creds
        .map((rec) => rec.getString("credential_id"))
        .filter(Boolean)
        .map((id) => ({ id, type: "public-key" }));
    } catch (_) {
      allowCredentials = [];
    }
  }

  const publicKey = {
    challenge,
    rpId,
    timeout: 60000,
    userVerification: "preferred",
    allowCredentials,
  };

  return e.json(200, {
    ...publicKey,
    mode: "login",
    challengeToken,
    publicKey,
  });
}

/**
 * POST /api/ktab/auth/passkey/register（需登录态）
 */
function handlePasskeyRegister(e, ctx) {
  const { app, RecordCtor, lib } = ctx;
  const body = lib.readBody(e);
  const credential = body.credential || body || {};
  const response = credential.response || {};

  const check = verifyClientDataChallengeAndOrigin({
    body,
    response,
    expectedType: "webauthn.create",
    expectedMode: "register",
    expectedUserId: e.auth.id,
    ctx,
  });
  if (!check.ok) {
    return lib.jsonError(e, check.status, check.message);
  }

  let parsedAuth = null;
  if (response.attestationObject) {
    parsedAuth = lib.parseAttestationObject(response.attestationObject);
  } else if (response.authenticatorData) {
    parsedAuth = lib.parseAuthenticatorData(
      lib.base64UrlDecodeToBytes(response.authenticatorData)
    );
  }

  if (parsedAuth && !isRpIdHashValid(parsedAuth, check.tokenPayload.rp, lib)) {
    return lib.jsonError(e, 403, "authenticatorData rpIdHash 与当前站点不匹配");
  }

  const credentialId = String(
    credential.id ||
      credential.rawId ||
      (parsedAuth && parsedAuth.credentialId) ||
      ""
  ).trim();
  if (!credentialId) {
    return lib.jsonError(e, 400, "缺少 credential.id");
  }

  // 优先从 attestationObject / authenticatorData 精确提取标准 COSE_Key 字节（Base64URL），无 COSE 时兼容 SPKI DER，并强制校验公钥结构与曲线点合法性
  const coseKeyB64Url = (parsedAuth && parsedAuth.cosePublicKeyB64Url) || "";
  const fallbackKeyB64Url = String(response.publicKey || "").trim();
  const publicKey = String(coseKeyB64Url || fallbackKeyB64Url).trim();
  if (!publicKey) {
    return lib.jsonError(e, 400, "缺少 Passkey 公钥数据");
  }
  if (!lib.parseWebAuthnPublicKey(publicKey)) {
    return lib.jsonError(
      e,
      400,
      "无效或不支持的 Passkey 公钥格式（仅支持标准 ES256 P-256 与 RS256）"
    );
  }

  const aaguid =
    (parsedAuth && parsedAuth.aaguid) ||
    "00000000-0000-0000-0000-000000000000";
  const ua =
    (e.request && e.request.header && e.request.header.get("User-Agent")) || "";
  const platform = lib.resolveProviderName(aaguid, ua);
  const deviceName = String(body.name || "").trim() || platform;
  const nowIso = new Date().toISOString();

  if (lib.findFirstOrNull(app, "passkeys", "credential_id", credentialId)) {
    return lib.jsonError(e, 409, "该 Passkey 凭证已绑定");
  }

  const col = app.findCollectionByNameOrId("passkeys");
  const rec = new RecordCtor(col);
  rec.set("user", e.auth.id);
  rec.set("credential_id", credentialId);
  rec.set("public_key", publicKey);
  rec.set("counter", (parsedAuth && parsedAuth.counter) || 0);
  rec.set("name", deviceName);
  rec.set("aaguid", aaguid);
  rec.set("platform", platform);
  rec.set("last_used_at", nowIso);
  app.save(rec);

  const passkeyInfo = {
    id: rec.id,
    credentialId,
    name: deviceName,
    aaguid,
    platform,
    created: nowIso,
    addedAt: nowIso,
    lastUsed: nowIso,
  };

  return e.json(200, {
    ...passkeyInfo,
    passkey: passkeyInfo,
  });
}

/**
 * POST /api/ktab/auth/passkey/login
 */
function handlePasskeyLogin(e, ctx) {
  const { app, os, lib } = ctx;
  const body = lib.readBody(e);
  const credential = body.credential || body || {};
  const response = credential.response || {};

  const check = verifyClientDataChallengeAndOrigin({
    body,
    response,
    expectedType: "webauthn.get",
    expectedMode: "login",
    expectedUserId: undefined,
    ctx,
  });
  if (!check.ok) {
    return lib.jsonError(e, check.status, check.message);
  }

  const credentialId = String(credential.id || credential.rawId || "").trim();
  if (
    !credentialId ||
    !response.authenticatorData ||
    !response.signature ||
    !response.clientDataJSON
  ) {
    return lib.jsonError(
      e,
      400,
      "缺少 Passkey 断言字段（credential.id / authenticatorData / clientDataJSON / signature）"
    );
  }

  const sigBytes = lib.base64UrlDecodeToBytes(String(response.signature));
  if (!isPlausibleWebAuthnSignature(sigBytes)) {
    return lib.jsonError(e, 401, "无效的 Passkey 密码学签名格式");
  }

  const authDataBytes = lib.base64UrlDecodeToBytes(
    String(response.authenticatorData)
  );
  const parsedAuth = lib.parseAuthenticatorData(authDataBytes);
  if (!parsedAuth || !parsedAuth.userPresent) {
    return lib.jsonError(e, 400, "authenticatorData 校验失败（缺少 UP 标志位）");
  }
  if (!isRpIdHashValid(parsedAuth, check.tokenPayload.rp, lib)) {
    return lib.jsonError(e, 403, "authenticatorData rpIdHash 与当前站点不匹配");
  }

  const passkeyRec = lib.findFirstOrNull(app, "passkeys", "credential_id", credentialId);
  if (!passkeyRec) {
    return lib.jsonError(e, 404, "未找到对应的 Passkey 凭证，请确认已绑定此设备");
  }

  const ownerUserId = passkeyRec.getString("user");
  if (check.tokenPayload.u && check.tokenPayload.u !== ownerUserId) {
    return lib.jsonError(e, 403, "Passkey 凭证与发起挑战的账号不匹配");
  }
  if (response.userHandle) {
    const handleUserId = lib.base64UrlDecodeToUtf8(String(response.userHandle));
    if (handleUserId && handleUserId !== ownerUserId) {
      return lib.jsonError(e, 403, "Passkey userHandle 与凭证归属账号不匹配");
    }
  }

  let userRec = null;
  try {
    userRec = app.findRecordById("users", ownerUserId);
  } catch (_) {
    userRec = null;
  }
  if (!userRec) {
    return lib.jsonError(e, 404, "凭证关联的账号不存在");
  }

  if (check.tokenPayload.eh) {
    const ownerEmailTag = computeEmailChallengeTag(
      userRec.getString("email"),
      getChallengeSecret(os),
      lib
    );
    if (!lib.constantTimeEqual(check.tokenPayload.eh, ownerEmailTag)) {
      return lib.jsonError(e, 403, "Passkey 凭证与发起挑战的账号不匹配");
    }
  }

  // 强制执行真实公钥密码学验签（authenticatorData || SHA256(clientDataJSON)），在更新 counter 前拦截任何伪造或篡改签名
  const storedPublicKey = String(passkeyRec.getString("public_key") || "").trim();
  const clientDataBytes = lib.base64UrlDecodeToBytes(
    String(response.clientDataJSON)
  );
  if (
    !storedPublicKey ||
    !lib.verifyWebAuthnSignature({
      publicKeyB64Url: storedPublicKey,
      authenticatorDataBytes: authDataBytes,
      clientDataBytes,
      signatureBytes: sigBytes,
    })
  ) {
    return lib.jsonError(e, 401, "Passkey 公钥密码学签名校验失败");
  }

  const prevCounter = passkeyRec.getInt("counter") || 0;
  if (
    parsedAuth.counter > 0 &&
    prevCounter > 0 &&
    parsedAuth.counter <= prevCounter
  ) {
    return lib.jsonError(e, 403, "检测到异常的 Passkey 签名计数，请重新验证");
  }

  const nowIso = new Date().toISOString();
  passkeyRec.set("counter", parsedAuth.counter);
  passkeyRec.set("last_used_at", nowIso);
  app.save(passkeyRec);

  userRec.ignoreEmailVisibility(true);
  const token = userRec.newAuthToken();

  return e.json(200, {
    token,
    record: userRec,
    authMethod: "passkey",
    passkey: {
      id: passkeyRec.id,
      name: passkeyRec.getString("name"),
      platform: passkeyRec.getString("platform"),
      aaguid: passkeyRec.getString("aaguid"),
      lastUsed: nowIso,
    },
  });
}

module.exports = {
  buildAllowedOrigins,
  resolveRpId,
  verifyClientDataChallengeAndOrigin,
  handlePasskeyOptions,
  handlePasskeyRegister,
  handlePasskeyLogin,
};
