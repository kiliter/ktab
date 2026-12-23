// ktab TOTP 6 位动态口令自定义路由处理器（RFC 6238 HMAC-SHA1，无 Email OTP）
"use strict";

function syncUserTotpFlag(app, userRec, enabled) {
  try {
    userRec.set("totp_enabled", Boolean(enabled));
    app.save(userRec);
  } catch (_) {
    // 忽略可选字段同步失败
  }
}

function findTotpRecord(app, userId) {
  try {
    return app.findFirstRecordByData("totp_secrets", "user", userId);
  } catch (_) {
    return null;
  }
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

  let rec = findTotpRecord(app, userId);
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
 * 支持 enroll（绑定确认）、2fa（密码后二次验证）与 login（未登录 TOTP / Password+TOTP）三种模式
 */
function handleTotpVerify(e, ctx) {
  const { app, lib } = ctx;
  const body = (e.requestInfo && e.requestInfo().body) || {};
  const code = String(body.code || "").replace(/\s+/g, "");
  const mode = String(body.mode || (e.auth ? "enroll" : "login"));

  if (!/^\d{6}$/.test(code)) {
    const msg = "请输入完整的 6 位数字 TOTP 动态口令";
    return e.json(400, { valid: false, error: msg, message: msg });
  }

  // 模式 1/2：已携带登录态（enroll 或 2fa）
  if (e.auth) {
    const totpRec = findTotpRecord(app, e.auth.id);
    if (!totpRec) {
      const msg = "尚未初始化 TOTP 密钥，请先调用 setup";
      return e.json(404, { valid: false, error: msg, message: msg });
    }
    if (mode === "2fa" && !totpRec.getBool("enabled")) {
      const msg = "当前账号尚未启用 TOTP 验证器";
      return e.json(400, { valid: false, error: msg, message: msg });
    }

    if (!lib.verifyTotpCode(totpRec.getString("secret"), code, Date.now(), 1)) {
      const msg = "TOTP 验证码错误或已过期";
      return e.json(400, { valid: false, error: msg, message: msg });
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

  // 模式 3：未登录态 TOTP / Password+TOTP 登录
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!email) {
    const msg = "请提供账号邮箱";
    return e.json(400, { valid: false, error: msg, message: msg });
  }

  let userRec = null;
  try {
    userRec = app.findFirstRecordByData("users", "email", email);
  } catch (_) {
    userRec = null;
  }
  if (!userRec) {
    const msg = "账号或验证码不正确";
    return e.json(401, { valid: false, error: msg, message: msg });
  }

  if (password && !userRec.validatePassword(password)) {
    const msg = "邮箱或密码不正确";
    return e.json(401, { valid: false, error: msg, message: msg });
  }

  const totpRec = findTotpRecord(app, userRec.id);
  if (!totpRec || !totpRec.getBool("enabled")) {
    const msg = "该账号尚未启用 TOTP 验证器";
    return e.json(400, { valid: false, error: msg, message: msg });
  }

  if (!lib.verifyTotpCode(totpRec.getString("secret"), code, Date.now(), 1)) {
    const msg = "TOTP 验证码错误或已过期";
    return e.json(401, { valid: false, error: msg, message: msg });
  }

  const nowIso = new Date().toISOString();
  totpRec.set("verified_at", nowIso);
  app.save(totpRec);

  userRec.ignoreEmailVisibility(true);
  return e.json(200, {
    valid: true,
    verified: true,
    token: userRec.newAuthToken(),
    record: userRec,
    authMethod: password ? "password+totp" : "totp",
  });
}

/**
 * POST /api/ktab/auth/totp/disable（需登录态）
 */
function handleTotpDisable(e, ctx) {
  const { app, lib } = ctx;
  const body = (e.requestInfo && e.requestInfo().body) || {};
  const code = String(body.code || "").replace(/\s+/g, "");

  const totpRec = findTotpRecord(app, e.auth.id);
  if (!totpRec || !totpRec.getBool("enabled")) {
    return e.json(200, { disabled: true, enabled: false });
  }

  if (!lib.verifyTotpCode(totpRec.getString("secret"), code, Date.now(), 1)) {
    const msg = "请输入有效的 6 位 TOTP 验证码以关闭两步验证";
    return e.json(400, { error: msg, message: msg });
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
