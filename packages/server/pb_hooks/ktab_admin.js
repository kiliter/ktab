// ktab 系统初始化引导与管理员专属账号管理处理器（严禁公开自助注册）
"use strict";

function resolveLib(ctx) {
  return (ctx && ctx.lib) || require(__hooks + "/ktab_lib.js");
}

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

function createAndSeedUserRecord(app, RecordCtor, params) {
  const usersCol = app.findCollectionByNameOrId("users");
  const userRec = new RecordCtor(usersCol);
  userRec.set("email", params.email);
  userRec.set("name", params.name);
  userRec.set("role", params.role);
  userRec.set("emailVisibility", true);
  userRec.set("verified", true);
  userRec.setPassword(params.password);
  app.save(userRec);

  seedDefaultGroupForUser(app, RecordCtor, userRec.id);
  userRec.ignoreEmailVisibility(true);
  return userRec;
}

/**
 * GET /api/ktab/system/status（公开）
 */
function handleSystemStatus(e, ctx) {
  const lib = resolveLib(ctx);
  const totalUsers = ctx.app.countRecords("users");
  return e.json(200, {
    initialized: totalUsers > 0,
    allowSelfRegister: false,
    instanceId:
      lib && typeof lib.resolveProcessInstanceId === "function"
        ? lib.resolveProcessInstanceId(ctx.app)
        : "",
  });
}

/**
 * POST /api/ktab/system/setup（仅当系统零账号时开放，一旦初始化完成永久返回 403）
 */
function handleSystemSetup(e, ctx) {
  const lib = resolveLib(ctx);
  const { app, RecordCtor } = ctx;
  if (app.countRecords("users") > 0) {
    return lib.jsonError(e, 403, "系统已完成管理员初始化，请直接登录");
  }

  const body = lib.readBody(e);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const displayName = String(body.name || "").trim() || email.split("@")[0] || "Admin";

  if (!isValidEmail(email)) {
    return lib.jsonError(e, 400, "请输入合法的管理员邮箱地址");
  }
  if (password.length < 8) {
    return lib.jsonError(e, 400, "管理员密码长度不能少于 8 位");
  }

  const adminRec = createAndSeedUserRecord(app, RecordCtor, {
    email,
    name: displayName,
    password,
    role: "admin",
  });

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
  const lib = resolveLib(ctx);
  if (!lib.requireAdmin(e, "仅系统管理员可查看账号列表")) return;

  const records = ctx.app.findRecordsByFilter("users", "id != ''", "-created", 200, 0);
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
  const lib = resolveLib(ctx);
  const { app, RecordCtor } = ctx;
  if (!lib.requireAdmin(e, "仅系统管理员可创建新账号")) return;

  const body = lib.readBody(e);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const name = String(body.name || "").trim() || email.split("@")[0] || "Member";
  const role = body.role === "admin" ? "admin" : "member";

  if (!isValidEmail(email)) {
    return lib.jsonError(e, 400, "请输入合法的邮箱地址");
  }
  if (password.length < 8) {
    return lib.jsonError(e, 400, "初始密码长度不能少于 8 位");
  }
  if (lib.findFirstOrNull(app, "users", "email", email)) {
    return lib.jsonError(e, 409, "该邮箱账号已存在");
  }

  const userRec = createAndSeedUserRecord(app, RecordCtor, {
    email,
    name,
    password,
    role,
  });

  return e.json(201, {
    user: serializeUserSummary(userRec),
  });
}

/**
 * DELETE /api/ktab/admin/users/{id}（仅管理员可删除其他账号）
 */
function handleAdminDeleteUser(e, ctx) {
  const lib = resolveLib(ctx);
  const { app } = ctx;
  if (!lib.requireAdmin(e, "仅系统管理员可删除账号")) return;

  const targetId = String(e.request.pathValue("id") || "").trim();
  if (!targetId) {
    return lib.jsonError(e, 400, "缺少目标账号 ID");
  }
  if (targetId === e.auth.id) {
    return lib.jsonError(e, 400, "不能删除当前登录的管理员账号");
  }

  let targetRec = null;
  try {
    targetRec = app.findRecordById("users", targetId);
  } catch (_) {
    targetRec = null;
  }
  if (!targetRec) {
    return lib.jsonError(e, 404, "目标账号不存在");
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
