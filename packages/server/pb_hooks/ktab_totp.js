// ktab TOTP 6 位动态口令自定义路由处理器（RFC 6238 HMAC-SHA1，无 Email OTP）
"use strict";

const TOTP_USED_PREFIX = "ktab_totp_used:";
const TOTP_USED_INDEX_KEY = "ktab_totp_used_idx";
const TOTP_FAIL_PREFIX = "ktab_totp_fail:";
const TOTP_FAIL_INDEX_KEY = "ktab_totp_fail_idx";
const TOTP_REPLAY_TTL_MS = 95 * 1000;
const TOTP_LOCKOUT_TTL_MS = 5 * 60 * 1000;
const MAX_TOTP_FAILURES = 5;

function syncUserTotpFlag(app, userRec, enabled) {
  try {
    userRec.set("totp_enabled", Boolean(enabled));
    app.save(userRec);
  } catch (_) {
    // 忽略可选字段同步失败
  }
}

function findTotpRecord(app, lib, userId) {
  return lib.findFirstOrNull(app, "totp_secrets", "user", userId);
}

function checkTotpRateLimit(store, userId, nowMs) {
  if (!store) return { blocked: false, count: 0 };
  try {
    const raw = store.get(TOTP_FAIL_PREFIX + userId);
    if (!raw) return { blocked: false, count: 0 };
    const parsed = JSON.parse(String(raw));
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= nowMs) {
      store.remove(TOTP_FAIL_PREFIX + userId);
      return { blocked: false, count: 0 };
    }
    return {
      blocked: Number(parsed.count || 0) >= MAX_TOTP_FAILURES,
      count: Number(parsed.count || 0),
    };
  } catch (_) {
    return { blocked: false, count: 0 };
  }
}

function recordTotpFailure(store, lib, userId, prevCount, nowMs) {
  if (!store) return;
  try {
    const nextExp = nowMs + TOTP_LOCKOUT_TTL_MS;
    lib.trackBoundedStoreEntry(
      store,
      TOTP_FAIL_INDEX_KEY,
      TOTP_FAIL_PREFIX,
      userId,
      JSON.stringify({ count: prevCount + 1, exp: nextExp }),
      nextExp,
      nowMs,
      256
    );
  } catch (_) {}
}

function clearTotpFailures(store, userId) {
  if (!store) return;
  try {
    store.remove(TOTP_FAIL_PREFIX + userId);
  } catch (_) {}
}

function isTotpLoginCodeReplayed(store, userId, code, nowMs) {
  if (!store) return false;
  try {
    const raw = store.get(TOTP_USED_PREFIX + userId + ":" + code);
    if (!raw) return false;
    const exp = Number(raw);
    return Number.isFinite(exp) && exp > nowMs;
  } catch (_) {
    return false;
  }
}

function markTotpLoginCodeConsumed(store, lib, userId, code, nowMs) {
  if (!store) return;
  try {
    const id = userId + ":" + code;
    const exp = nowMs + TOTP_REPLAY_TTL_MS;
    lib.trackBoundedStoreEntry(
      store,
      TOTP_USED_INDEX_KEY,
      TOTP_USED_PREFIX,
      id,
      String(exp),
      exp,
      nowMs,
      256
    );
  } catch (_) {}
}

/**
 * POST /api/ktab/auth/totp/setup（需登录态）
 */
function handleTotpSetup(e, ctx) {
  const { app, os, security, RecordCtor, lib } = ctx;
  const userId = e.auth.id;
  const account = e.auth.getString("email") || userId;
  const issuer = os.getenv("KTAB_RP_NAME") || "ktab";

  const secretBase32 = lib.generateTotpSecretFromRandomString(
    security.randomString(32)
  );

  let rec = findTotpRecord(app, lib, userId);
  if (!rec) {
    const col = app.findCollectionByNameOrId("totp_secrets");
    rec = new RecordCtor(col);
    rec.set("user", userId);
  }

  rec.set("secret", secretBase32);
  rec.set("enabled", false);
  rec.set("verified_at", "");
  app.save(rec);

  const label = encodeURIComponent(issuer + ":" + account);
  const otpauthUrl =
    "otpauth://totp/" +
    label +
    "?secret=" +
    secretBase32 +
    "&issuer=" +
    encodeURIComponent(issuer) +
    "&algorithm=SHA1&digits=6&period=30";

  return e.json(200, {
    secret: secretBase32,
    otpauthUrl,
    issuer,
    account,
    enabled: false,
  });
}

/**
 * POST /api/ktab/auth/totp/verify
 * - enroll / 2fa: 需携带已认证 e.auth
 * - 未携带 e.auth 时强制要求同时校验有效密码（杜绝免密仅凭 6 位数字暴破登录），并执行防重放与失败限流
 */
function handleTotpVerify(e, ctx) {
  const { app, lib } = ctx;
  const body = lib.readBody(e);
  const code = String(body.code || "").replace(/\s+/g, "");
  const mode = String(body.mode || (e.auth ? "enroll" : "login"));
  const nowMs = Date.now();
  const store = typeof app.store === "function" ? app.store() : null;

  if (!/^\d{6}$/.test(code)) {
    return lib.jsonError(e, 400, "请输入完整的 6 位数字 TOTP 动态口令", { valid: false });
  }

  if (e.auth) {
    const rl = checkTotpRateLimit(store, e.auth.id, nowMs);
    if (rl.blocked) {
      return lib.jsonError(e, 429, "验证码连续错误次数过多，请 5 分钟后再试", { valid: false });
    }

    const totpRec = findTotpRecord(app, lib, e.auth.id);
    if (!totpRec) {
      return lib.jsonError(e, 404, "尚未初始化 TOTP 密钥，请先调用 setup", { valid: false });
    }
    if (mode === "2fa" && !totpRec.getBool("enabled")) {
      return lib.jsonError(e, 400, "当前账号尚未启用 TOTP 验证器", { valid: false });
    }
    if (mode === "2fa" && isTotpLoginCodeReplayed(store, e.auth.id, code, nowMs)) {
      return lib.jsonError(e, 400, "该动态验证码已被使用，请等待下一组 6 位验证码", {
        valid: false,
      });
    }

    if (!lib.verifyTotpCode(totpRec.getString("secret"), code, nowMs, 1)) {
      recordTotpFailure(store, lib, e.auth.id, rl.count, nowMs);
      return lib.jsonError(e, 400, "TOTP 验证码错误或已过期", { valid: false });
    }

    clearTotpFailures(store, e.auth.id);
    if (mode === "2fa") {
      markTotpLoginCodeConsumed(store, lib, e.auth.id, code, nowMs);
    }

    const nowIso = new Date().toISOString();
    totpRec.set("enabled", true);
    totpRec.set("verified_at", nowIso);
    app.save(totpRec);
    syncUserTotpFlag(app, e.auth, true);

    if (mode === "2fa") {
      e.auth.ignoreEmailVisibility(true);
      return e.json(200, {
        valid: true,
        verified: true,
        enabled: true,
        verifiedAt: nowIso,
        token: e.auth.newAuthToken(),
        record: e.auth,
        authMethod: "password+totp",
      });
    }

    return e.json(200, {
      valid: true,
      verified: true,
      enabled: true,
      verifiedAt: nowIso,
    });
  }

  // 未携带 JWT 的 Password + TOTP 联合登录（强制校验密码，符合 BAN-17 两步验证模型）
  const email = String(body.email || "").trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) {
    return lib.jsonError(e, 401, "请先通过邮箱与密码验证身份后再完成两步验证", {
      valid: false,
    });
  }

  const userRec = lib.findFirstOrNull(app, "users", "email", email);
  if (!userRec) {
    return lib.jsonError(e, 401, "邮箱或密码不正确", { valid: false });
  }

  const rl = checkTotpRateLimit(store, userRec.id, nowMs);
  if (rl.blocked) {
    return lib.jsonError(e, 429, "验证失败次数过多，请 5 分钟后再试", { valid: false });
  }

  if (!userRec.validatePassword(password)) {
    recordTotpFailure(store, lib, userRec.id, rl.count, nowMs);
    return lib.jsonError(e, 401, "邮箱或密码不正确", { valid: false });
  }

  const totpRec = findTotpRecord(app, lib, userRec.id);
  if (!totpRec || !totpRec.getBool("enabled")) {
    return lib.jsonError(e, 400, "该账号尚未启用 TOTP 验证器", { valid: false });
  }
  if (isTotpLoginCodeReplayed(store, userRec.id, code, nowMs)) {
    return lib.jsonError(e, 401, "该动态验证码已被使用，请等待下一组验证码", { valid: false });
  }
  if (!lib.verifyTotpCode(totpRec.getString("secret"), code, nowMs, 1)) {
    recordTotpFailure(store, lib, userRec.id, rl.count, nowMs);
    return lib.jsonError(e, 401, "TOTP 验证码错误或已过期", { valid: false });
  }

  clearTotpFailures(store, userRec.id);
  markTotpLoginCodeConsumed(store, lib, userRec.id, code, nowMs);

  const nowIso = new Date().toISOString();
  totpRec.set("verified_at", nowIso);
  app.save(totpRec);

  userRec.ignoreEmailVisibility(true);
  return e.json(200, {
    valid: true,
    verified: true,
    token: userRec.newAuthToken(),
    record: userRec,
    authMethod: "password+totp",
  });
}

/**
 * POST /api/ktab/auth/totp/disable（需登录态）
 */
function handleTotpDisable(e, ctx) {
  const { app, lib } = ctx;
  const body = lib.readBody(e);
  const code = String(body.code || "").replace(/\s+/g, "");

  const totpRec = findTotpRecord(app, lib, e.auth.id);
  if (!totpRec || !totpRec.getBool("enabled")) {
    return e.json(200, { disabled: true, enabled: false });
  }

  if (!lib.verifyTotpCode(totpRec.getString("secret"), code, Date.now(), 1)) {
    return lib.jsonError(e, 400, "请输入有效的 6 位 TOTP 验证码以关闭两步验证");
  }

  totpRec.set("enabled", false);
  app.save(totpRec);
  syncUserTotpFlag(app, e.auth, false);

  return e.json(200, { disabled: true, enabled: false });
}

module.exports = {
  handleTotpSetup,
  handleTotpVerify,
  handleTotpDisable,
};
