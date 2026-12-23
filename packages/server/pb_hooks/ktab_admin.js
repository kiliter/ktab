// ktab 系统初始化引导与管理员专属账号管理处理器（严禁公开自助注册）
"use strict";

function serializeUserSummary(rec) {
  return {
    id: rec.id,
    email: rec.getString("email"),
    name: rec.getString("name") || rec.getString("email").split("@")[0] || "User",
    role: rec.getString("role") === "admin" ? "admin" : "member",
    totp_enabled: rec.getBool("totp_enabled"),
    created: rec.getString("created"),
  };
}

function seedDefaultGroupForUser(app, RecordCtor, userId) {
  try {
    const groupsCol = app.findCollectionByNameOrId("groups");
    const grp = new RecordCtor(groupsCol);
    grp.set("user", userId);
    grp.set("name", "常用工作台");
    grp.set("accent", "#2563EB");
    grp.set("wallpaper_url", "/wallpapers/sunset-clouds.jpg");
    grp.set("sort_order", 1000);
    grp.set("updated_at_ms", Date.now());
    grp.set("deleted_at_ms", 0);
    app.save(grp);
  } catch (_) {
    // 忽略默认分组写入异常（不阻断账号创建）
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * GET /api/ktab/system/status（公开）
 * 返回系统是否已完成首个管理员初始化，用于前端决定重定向到首次安装引导页或登录页
 */
function handleSystemStatus(e, ctx) {
  const { app } = ctx;
  const totalUsers = app.countRecords("users");
  return e.json(200, {
    initialized: totalUsers > 0,
    allowSelfRegister: false,
  });
}

/**
 * POST /api/ktab/system/setup（仅当系统零账号时开放，一旦初始化完成永久返回 403）
 * 创建首个系统管理员账号并直接签发登录 Token
 */
function handleSystemSetup(e, ctx) {
  const { app, RecordCtor } = ctx;
  const totalUsers = app.countRecords("users");
  if (totalUsers > 0) {
    const msg = "系统已完成管理员初始化，请直接登录";
    return e.json(403, { error: msg, message: msg });
  }

  const body = (e.requestInfo && e.requestInfo().body) || {};
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");
  const displayName = String(body.name || "").trim() || email.split("@")[0] || "Admin";

  if (!isValidEmail(email)) {
    const msg = "请输入合法的管理员邮箱地址";
    return e.json(400, { error: msg, message: msg });
  }
  if (password.length < 8) {
    const msg = "管理员密码长度不能少于 8 位";
    return e.json(400, { error: msg, message: msg });
  }

  const usersCol = app.findCollectionByNameOrId("users");
  const adminRec = new RecordCtor(usersCol);
  adminRec.set("email", email);
  adminRec.set("name", displayName);
  adminRec.set("role", "admin");
  adminRec.set("emailVisibility", true);
  adminRec.set("verified", true);
  adminRec.setPassword(password);
  app.save(adminRec);

  seedDefaultGroupForUser(app, RecordCtor, adminRec.id);

  adminRec.ignoreEmailVisibility(true);
  return e.json(200, {
    initialized: true,
    token: adminRec.newAuthToken(),
    record: serializeUserSummary(adminRec),
  });
}

/**
 * GET /api/ktab/admin/users（仅管理员）
 */
function handleAdminListUsers(e, ctx) {
  const { app } = ctx;
  if (!e.auth || e.auth.getString("role") !== "admin") {
    const msg = "仅系统管理员可查看账号列表";
    return e.json(403, { error: msg, message: msg });
  }

  const records = app.findRecordsByFilter("users", "id != ''", "-created", 200, 0);
  const users = records.map((rec) => {
    rec.ignoreEmailVisibility(true);
    return serializeUserSummary(rec);
  });

  return e.json(200, { users });
}

/**
 * POST /api/ktab/admin/users（仅管理员可创建新账号）
 */
function handleAdminCreateUser(e, ctx) {
  const { app, RecordCtor } = ctx;
  if (!e.auth || e.auth.getString("role") !== "admin") {
    const msg = "仅系统管理员可创建新账号";
    return e.json(403, { error: msg, message: msg });
  }

  const body = (e.requestInfo && e.requestInfo().body) || {};
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");
  const name = String(body.name || "").trim() || email.split("@")[0] || "Member";
  const role = body.role === "admin" ? "admin" : "member";

  if (!isValidEmail(email)) {
    const msg = "请输入合法的邮箱地址";
    return e.json(400, { error: msg, message: msg });
  }
  if (password.length < 8) {
    const msg = "初始密码长度不能少于 8 位";
    return e.json(400, { error: msg, message: msg });
  }

  let existing = null;
  try {
    existing = app.findFirstRecordByData("users", "email", email);
  } catch (_) {
    existing = null;
  }
  if (existing) {
    const msg = "该邮箱账号已存在";
    return e.json(409, { error: msg, message: msg });
  }

  const usersCol = app.findCollectionByNameOrId("users");
  const userRec = new RecordCtor(usersCol);
  userRec.set("email", email);
  userRec.set("name", name);
  userRec.set("role", role);
  userRec.set("emailVisibility", true);
  userRec.set("verified", true);
  userRec.setPassword(password);
  app.save(userRec);

  seedDefaultGroupForUser(app, RecordCtor, userRec.id);

  userRec.ignoreEmailVisibility(true);
  return e.json(201, {
    user: serializeUserSummary(userRec),
  });
}

/**
 * DELETE /api/ktab/admin/users/{id}（仅管理员可删除其他账号）
 */
function handleAdminDeleteUser(e, ctx) {
  const { app } = ctx;
  if (!e.auth || e.auth.getString("role") !== "admin") {
    const msg = "仅系统管理员可删除账号";
    return e.json(403, { error: msg, message: msg });
  }

  const targetId = String(e.request.pathValue("id") || "").trim();
  if (!targetId) {
    const msg = "缺少目标账号 ID";
    return e.json(400, { error: msg, message: msg });
  }
  if (targetId === e.auth.id) {
    const msg = "不能删除当前登录的管理员账号";
    return e.json(400, { error: msg, message: msg });
  }

  let targetRec = null;
  try {
    targetRec = app.findRecordById("users", targetId);
  } catch (_) {
    targetRec = null;
  }
  if (!targetRec) {
    const msg = "目标账号不存在";
    return e.json(404, { error: msg, message: msg });
  }

  app.delete(targetRec);
  return e.json(200, { deleted: true, id: targetId });
}

module.exports = {
  handleSystemStatus,
  handleSystemSetup,
  handleAdminListUsers,
  handleAdminCreateUser,
  handleAdminDeleteUser,
};
