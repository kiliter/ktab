/// <reference path="../pb_data/types.d.ts" />

/**
 * ktab v1.0 核心数据表自动迁移（PocketBase v0.23+ JSVM 语法）
 *
 * 创建 6 张严格按用户隔离（@request.auth.id != "" && user = @request.auth.id）的数据集合：
 *  1. groups        - 书签分组（支持 Tab 专属壁纸与 Fractional 排序）
 *  2. bookmarks     - 书签卡片（支持多环境 JSON、自定义图标与 Tombstone 软删除）
 *  3. wallpapers    - 自定义壁纸库（原图 + 缩略图 + 明暗色感）
 *  4. user_settings - 用户外观与搜索引擎配置（每用户唯一）
 *  5. passkeys      - WebAuthn Passkey 凭证（自动识别 Bitwarden / Touch ID / YubiKey 等提供方）
 *  6. totp_secrets  - TOTP 6 位动态口令密钥（RFC 6238 HMAC-SHA1，不含 Email OTP）
 */
migrate(
  (app) => {
    const usersCollection = app.findCollectionByNameOrId("users");
    const ownerRule = '@request.auth.id != "" && user = @request.auth.id';

    // 为内置 users 集合补充可选的 totp_enabled / role 字段，并强制关闭公开自主注册（仅首次安装初始化与管理员可创建账号）
    try {
      let usersChanged = false;
      if (!usersCollection.fields.getByName("totp_enabled")) {
        usersCollection.fields.add(
          new BoolField({
            name: "totp_enabled",
          })
        );
        usersChanged = true;
      }
      if (!usersCollection.fields.getByName("role")) {
        usersCollection.fields.add(
          new TextField({
            name: "role",
            max: 32,
          })
        );
        usersChanged = true;
      }
      // 禁用公开注册（createRule = null），禁止普通用户越权修改自身 role
      if (usersCollection.createRule !== null) {
        usersCollection.createRule = null;
        usersChanged = true;
      }
      const safeUpdateRule =
        '@request.auth.id != "" && id = @request.auth.id && (@request.body.role:isset = false || @request.body.role = role)';
      if (usersCollection.updateRule !== safeUpdateRule) {
        usersCollection.updateRule = safeUpdateRule;
        usersChanged = true;
      }
      if (usersChanged) {
        app.save(usersCollection);
      }
    } catch (_) {
      // 忽略已存在或版本差异
    }

    const imageMimeTypes = [
      "image/webp",
      "image/png",
      "image/jpeg",
      "image/avif",
      "image/gif",
      "image/svg+xml",
      "image/x-icon",
      "image/vnd.microsoft.icon",
    ];

    const autodateFields = [
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];

    const ensureCollection = (config) => {
      try {
        app.findCollectionByNameOrId(config.name);
        return;
      } catch (_) {
        // 不存在则创建
      }
      const collection = new Collection({
        ...config,
        fields: [...config.fields, ...autodateFields],
      });
      app.save(collection);
    };

    // 1. groups
    ensureCollection({
      name: "groups",
      type: "base",
      listRule: ownerRule,
      viewRule: ownerRule,
      createRule: ownerRule,
      updateRule: ownerRule,
      deleteRule: ownerRule,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: "name", type: "text", required: true, max: 120 },
        { name: "accent", type: "text", required: false, max: 32 },
        { name: "wallpaper_url", type: "text", required: false, max: 2048 },
        {
          name: "wallpaper_file",
          type: "file",
          required: false,
          maxSelect: 1,
          maxSize: 15728640, // 15MB
          mimeTypes: imageMimeTypes,
        },
        { name: "sort_order", type: "number", required: false },
        { name: "updated_at_ms", type: "number", required: false },
        { name: "deleted_at_ms", type: "number", required: false },
      ],
      indexes: [
        "CREATE INDEX idx_groups_user_updated ON groups (user, updated_at_ms)",
        "CREATE INDEX idx_groups_user_sort ON groups (user, sort_order)",
      ],
    });

    // 2. bookmarks
    ensureCollection({
      name: "bookmarks",
      type: "base",
      listRule: ownerRule,
      viewRule: ownerRule,
      createRule: ownerRule,
      updateRule: ownerRule,
      deleteRule: ownerRule,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: "group_id", type: "text", required: true, max: 64 },
        { name: "title", type: "text", required: true, max: 200 },
        { name: "url", type: "text", required: true, max: 2048 },
        {
          name: "environments",
          type: "json",
          required: false,
          maxSize: 1048576, // 1MB: [{id, label, tone, url, note}]
        },
        { name: "icon_type", type: "text", required: false, max: 32 },
        { name: "icon_value", type: "text", required: false, max: 262144 },
        {
          name: "icon_file",
          type: "file",
          required: false,
          maxSelect: 1,
          maxSize: 2097152, // 2MB
          mimeTypes: imageMimeTypes,
        },
        { name: "accent_color", type: "text", required: false, max: 32 },
        { name: "source_tag", type: "text", required: false, max: 64 },
        { name: "subtitle", type: "text", required: false, max: 240 },
        { name: "sort_order", type: "number", required: false },
        { name: "updated_at_ms", type: "number", required: false },
        { name: "deleted_at_ms", type: "number", required: false },
      ],
      indexes: [
        "CREATE INDEX idx_bookmarks_user_updated ON bookmarks (user, updated_at_ms)",
        "CREATE INDEX idx_bookmarks_user_group ON bookmarks (user, group_id, sort_order)",
      ],
    });

    // 3. wallpapers
    ensureCollection({
      name: "wallpapers",
      type: "base",
      listRule: ownerRule,
      viewRule: ownerRule,
      createRule: ownerRule,
      updateRule: ownerRule,
      deleteRule: ownerRule,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: "name", type: "text", required: true, max: 120 },
        {
          name: "image_file",
          type: "file",
          required: false,
          maxSelect: 1,
          maxSize: 15728640, // 15MB
          mimeTypes: imageMimeTypes,
        },
        {
          name: "thumb_file",
          type: "file",
          required: false,
          maxSelect: 1,
          maxSize: 2097152, // 2MB
          mimeTypes: imageMimeTypes,
        },
        { name: "dominant_tone", type: "text", required: false, max: 16 },
        { name: "updated_at_ms", type: "number", required: false },
        { name: "deleted_at_ms", type: "number", required: false },
      ],
      indexes: [
        "CREATE INDEX idx_wallpapers_user_updated ON wallpapers (user, updated_at_ms)",
      ],
    });

    // 4. user_settings
    ensureCollection({
      name: "user_settings",
      type: "base",
      listRule: ownerRule,
      viewRule: ownerRule,
      createRule: ownerRule,
      updateRule: ownerRule,
      deleteRule: ownerRule,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: "appearance", type: "json", required: false, maxSize: 1048576 },
        { name: "engines", type: "json", required: false, maxSize: 1048576 },
        { name: "schema_version", type: "number", required: false },
        { name: "updated_at_ms", type: "number", required: false },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_user_settings_user ON user_settings (user)",
      ],
    });

    // 5. passkeys
    ensureCollection({
      name: "passkeys",
      type: "base",
      listRule: ownerRule,
      viewRule: ownerRule,
      createRule: ownerRule,
      updateRule: ownerRule,
      deleteRule: ownerRule,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: "credential_id", type: "text", required: true, max: 512 },
        { name: "public_key", type: "text", required: true, max: 4096 },
        { name: "counter", type: "number", required: false },
        { name: "name", type: "text", required: false, max: 120 },
        { name: "aaguid", type: "text", required: false, max: 64 },
        { name: "platform", type: "text", required: false, max: 120 },
        { name: "last_used_at", type: "text", required: false, max: 64 },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_passkeys_credential_id ON passkeys (credential_id)",
        "CREATE INDEX idx_passkeys_user ON passkeys (user)",
      ],
    });

    // 6. totp_secrets
    ensureCollection({
      name: "totp_secrets",
      type: "base",
      listRule: ownerRule,
      viewRule: ownerRule,
      createRule: ownerRule,
      updateRule: ownerRule,
      deleteRule: ownerRule,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: "secret",
          type: "text",
          required: true,
          max: 256,
          hidden: true,
        },
        { name: "enabled", type: "bool", required: false },
        { name: "verified_at", type: "text", required: false, max: 64 },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_totp_secrets_user ON totp_secrets (user)",
      ],
    });
  },
  (app) => {
    const names = [
      "totp_secrets",
      "passkeys",
      "user_settings",
      "wallpapers",
      "bookmarks",
      "groups",
    ];
    for (const name of names) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch (_) {
        // 忽略已删除的集合
      }
    }
  }
);
