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

function jsonError(e, status, msg) {
  return e.json(status, { error: msg, message: msg });
}

function getChallengeSecret(os) {
  return os.getenv("KTAB_CHALLENGE_SECRET") || DEFAULT_CHALLENGE_SECRET;
}

/**
 * 维护有界 Store 键索引，每次写入前清理已过期与超出上限的旧条目，防止内存累积
 */
function trackBoundedStoreEntry(store, indexKey, entryPrefix, id, valueStr, expMs, nowMs) {
  let list = [];
  try {
    const raw = store.get(indexKey);
    if (raw) {
      const parsed = JSON.parse(String(raw));
      if (Array.isArray(parsed)) list = parsed;
    }
  } catch (_) {
    list = [];
  }

  const active = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || !item.id || typeof item.exp !== "number") continue;
    if (item.exp <= nowMs || item.id === id) {
      try {
        store.remove(entryPrefix + item.id);
      } catch (_) {}
      continue;
    }
    active.push(item);
  }

  while (active.length >= MAX_TRACKED_CHALLENGES) {
    const oldest = active.shift();
    if (oldest && oldest.id) {
      try {
        store.remove(entryPrefix + oldest.id);
      } catch (_) {}
    }
  }

  store.set(entryPrefix + id, valueStr);
  active.push({ id, exp: expMs });
  store.set(indexKey, JSON.stringify(active));
}

function isChallengeConsumed(store, challenge) {
  try {
    return Boolean(store.get(CHALLENGE_USED_PREFIX + challenge));
  } catch (_) {
    return false;
  }
}

function markChallengeConsumed(store, challenge, expMs, nowMs) {
  try {
    store.remove(CHALLENGE_STORE_PREFIX + challenge);
  } catch (_) {}
  try {
    trackBoundedStoreEntry(
      store,
      CHALLENGE_USED_INDEX_KEY,
      CHALLENGE_USED_PREFIX,
      challenge,
      "1",
      Math.max(expMs || 0, nowMs + CHALLENGE_TTL_MS),
      nowMs
    );
  } catch (_) {}
}

function resolveRpId(e, os, lib) {
  const envRpId = String(os.getenv("KTAB_RP_ID") || "").trim();
  if (envRpId) return envRpId;

  const reqOrigin =
    (e.request && e.request.header && e.request.header.get("Origin")) || "";
  const parsedOrigin = lib.parseHttpUrl(reqOrigin);
  if (parsedOrigin) return parsedOrigin.hostname;

  const host = String((e.request && e.request.host) || "localhost").split(":")[0];
  return host || "localhost";
}

/**
 * 公共 WebAuthn 校验器：
 *  - 解析 clientDataJSON 与操作类型
 *  - 验证一次性 Challenge（HMAC challengeToken 与 $app.store() 双路径均强制单次消费防重放）
 *  - 校验 KTAB_RP_ORIGINS 白名单
 */
function verifyClientDataChallengeAndOrigin(params) {
  const { body, response, expectedType, expectedMode, expectedUserId, ctx } = params;
  const { app, os, security, lib } = ctx;
  const nowMs = Date.now();
  const store = app.store();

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
      return { ok: false, status: 400, message: "无效的 Challenge 令牌" };
    }
    const expectedSig = security.hs256(parts[0], secret);
    if (!security.equal(expectedSig, parts[1])) {
      return { ok: false, status: 400, message: "Challenge 签名校验失败" };
    }
    try {
      tokenPayload = JSON.parse(lib.base64UrlDecodeToUtf8(parts[0]));
    } catch (_) {
      tokenPayload = null;
    }

    // 单次消费防重放：拒绝 TTL 内已使用过的 challengeToken
    if (tokenPayload && tokenPayload.c && isChallengeConsumed(store, tokenPayload.c)) {
      return {
        ok: false,
        status: 400,
        message: "Challenge 已被使用，请重新发起验证",
      };
    }
  } else if (clientData.challenge) {
    if (isChallengeConsumed(store, clientData.challenge)) {
      return {
        ok: false,
        status: 400,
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
      status: 400,
      message:
        expectedMode === "register"
          ? "注册 Challenge 无效、已过期或不匹配当前账号"
          : "登录 Challenge 无效或已过期，请重试",
    };
  }

  // 原子标记该 Challenge 已消费并删除待用记录（阻断跨 challengeToken / store 双路径重放）
  markChallengeConsumed(store, tokenPayload.c, tokenPayload.exp, nowMs);

  // 来源白名单校验（若配置了 KTAB_RP_ORIGINS）
  const allowedOriginsRaw = String(os.getenv("KTAB_RP_ORIGINS") || "").trim();
  if (allowedOriginsRaw) {
    const allowedOrigins = allowedOriginsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      allowedOrigins.length > 0 &&
      allowedOrigins.indexOf(clientData.origin) === -1
    ) {
      return {
        ok: false,
        status: 403,
        message: "未授权的 WebAuthn Origin：" + clientData.origin,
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
  const body = (e.requestInfo && e.requestInfo().body) || {};
  const mode = body.mode === "register" ? "register" : "login";

  if (mode === "register" && !e.auth) {
    return jsonError(e, 401, "绑定 Passkey 前请先登录账号");
  }

  const nowMs = Date.now();
  const secret = getChallengeSecret(os);
  const rpName = os.getenv("KTAB_RP_NAME") || "ktab";
  const rpId = resolveRpId(e, os, lib);
  const challenge = lib.base64UrlEncodeUtf8(security.randomString(32));

  const payload = {
    c: challenge,
    m: mode,
    u: e.auth ? e.auth.id : "",
    rp: rpId,
    exp: nowMs + CHALLENGE_TTL_MS,
  };

  try {
    trackBoundedStoreEntry(
      app.store(),
      CHALLENGE_INDEX_KEY,
      CHALLENGE_STORE_PREFIX,
      challenge,
      JSON.stringify(payload),
      payload.exp,
      nowMs
    );
  } catch (_) {
    // 忽略 store 异常，仍可通过 challengeToken 校验
  }

  const payloadB64 = lib.base64UrlEncodeUtf8(JSON.stringify(payload));
  const challengeToken = payloadB64 + "." + security.hs256(payloadB64, secret);

  if (mode === "register") {
    const userId = e.auth.id;
    const email = e.auth.getString("email") || userId;
    const displayName = e.auth.getString("name") || email;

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
        name: email,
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

  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  let allowCredentials = [];
  if (email) {
    try {
      const user = app.findFirstRecordByData("users", "email", email);
      if (user) {
        const creds = app.findRecordsByFilter(
          "passkeys",
          "user = {:user}",
          "-created",
          50,
          0,
          { user: user.id }
        );
        allowCredentials = creds
          .map((rec) => rec.getString("credential_id"))
          .filter(Boolean)
          .map((id) => ({ id, type: "public-key" }));
      }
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
  const body = (e.requestInfo && e.requestInfo().body) || {};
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
    return jsonError(e, check.status, check.message);
  }

  let parsedAuth = null;
  if (response.attestationObject) {
    parsedAuth = lib.parseAttestationObject(response.attestationObject);
  } else if (response.authenticatorData) {
    parsedAuth = lib.parseAuthenticatorData(
      lib.base64UrlDecodeToBytes(response.authenticatorData)
    );
  }

  const credentialId = String(
    credential.id ||
      credential.rawId ||
      (parsedAuth && parsedAuth.credentialId) ||
      ""
  ).trim();
  if (!credentialId) {
    return jsonError(e, 400, "缺少 credential.id");
  }

  const publicKey = String(
    response.publicKey ||
      (parsedAuth && parsedAuth.cosePublicKeyB64Url) ||
      response.attestationObject ||
      ""
  ).trim();
  if (!publicKey) {
    return jsonError(e, 400, "缺少 Passkey 公钥数据");
  }

  const aaguid =
    (parsedAuth && parsedAuth.aaguid) ||
    "00000000-0000-0000-0000-000000000000";
  const ua =
    (e.request && e.request.header && e.request.header.get("User-Agent")) || "";
  const platform = lib.resolveProviderName(aaguid, ua);
  const deviceName = String(body.name || "").trim() || platform;
  const nowIso = new Date().toISOString();

  try {
    const dup = app.findFirstRecordByData(
      "passkeys",
      "credential_id",
      credentialId
    );
    if (dup) {
      return jsonError(e, 409, "该 Passkey 凭证已绑定");
    }
  } catch (_) {
    // 未找到说明可正常创建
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
  const { app, lib } = ctx;
  const body = (e.requestInfo && e.requestInfo().body) || {};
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
    return jsonError(e, check.status, check.message);
  }

  const credentialId = String(credential.id || credential.rawId || "").trim();
  if (!credentialId || !response.authenticatorData || !response.signature) {
    return jsonError(
      e,
      400,
      "缺少 Passkey 断言字段（credential.id / authenticatorData / signature）"
    );
  }

  const parsedAuth = lib.parseAuthenticatorData(
    lib.base64UrlDecodeToBytes(response.authenticatorData)
  );
  if (!parsedAuth || !parsedAuth.userPresent) {
    return jsonError(e, 400, "authenticatorData 校验失败（缺少 UP 标志位）");
  }

  let passkeyRec = null;
  try {
    passkeyRec = app.findFirstRecordByData(
      "passkeys",
      "credential_id",
      credentialId
    );
  } catch (_) {
    passkeyRec = null;
  }
  if (!passkeyRec) {
    return jsonError(e, 404, "未找到对应的 Passkey 凭证，请确认已绑定此设备");
  }

  // Counter 重放防护（云同步 Passkey 如 Bitwarden/iCloud 的 signCount 恒为 0，仅在 >0 时校验单调递增）
  const prevCounter = passkeyRec.getInt("counter") || 0;
  if (
    parsedAuth.counter > 0 &&
    prevCounter > 0 &&
    parsedAuth.counter <= prevCounter
  ) {
    return jsonError(e, 403, "检测到异常的 Passkey 签名计数，请重新验证");
  }

  let userRec = null;
  try {
    userRec = app.findRecordById("users", passkeyRec.getString("user"));
  } catch (_) {
    userRec = null;
  }
  if (!userRec) {
    return jsonError(e, 404, "凭证关联的账号不存在");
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
  verifyClientDataChallengeAndOrigin,
  handlePasskeyOptions,
  handlePasskeyRegister,
  handlePasskeyLogin,
};
