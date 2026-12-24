#!/bin/sh
# ==============================================================================
# ktab 容器内轻量进程守护与原子 OTA 热切换入口（免挂载 /var/run/docker.sock）
#
# 核心职责：
#  1. 作为容器 PID 1 托管 PocketBase 子进程，优雅转发 SIGTERM/SIGINT 信号；
#  2. 启动及热重启时自动比对「镜像内置版本 (/pb/defaults)」与「持久化 OTA 版本 (/pb/pb_data/ota)」，
#     防止 docker compose pull 新镜像后被旧 OTA 包降级，也保证重建容器不丢失已在线更新版本；
#  3. 捕获 Web 设置面板写入的 pending.json 热切换指令，原地拉起目标版本并执行 8 秒 /api/health 自检，
#     若新版本启动崩溃或自检超时，自动回滚至上一可用版本并记录回滚原因。
# ==============================================================================
set -eu

PB_BIN="${KTAB_PB_BIN:-/usr/local/bin/pocketbase}"
DEFAULTS_DIR="${KTAB_DEFAULTS_DIR:-/pb/defaults}"
DATA_DIR="${KTAB_DATA_DIR:-/pb/pb_data}"
LEGACY_ROOT="${KTAB_LEGACY_ROOT:-/pb}"
HTTP_ADDR="${KTAB_HTTP_ADDR:-0.0.0.0:8090}"
HEALTH_URL="${KTAB_HEALTH_URL:-http://127.0.0.1:8090/api/health}"
HEALTH_RETRIES="${KTAB_HEALTH_RETRIES:-16}"
HEALTH_INTERVAL="${KTAB_HEALTH_INTERVAL_SEC:-0.5}"

# 若用户执行非 serve 的一次性 CLI（如 superuser / migrate / --version），直接透传执行
if [ "$#" -gt 0 ] && [ "$1" != "serve" ]; then
  exec "$PB_BIN" "$@"
fi

OTA_DIR="${DATA_DIR}/ota"
RELEASES_DIR="${OTA_DIR}/releases"
STAGING_DIR="${OTA_DIR}/staging"
STATE_FILE="${OTA_DIR}/state.json"
PENDING_FILE="${OTA_DIR}/pending.json"
RESTART_FLAG="${OTA_DIR}/restart.flag"
PID_FILE="${OTA_DIR}/pb.pid"

mkdir -p "$DATA_DIR" "$RELEASES_DIR" "$STAGING_DIR"

# 从扁平 JSON 文件中安全读取字符串字段（兼容单行与多行格式化 JSON，纯 POSIX awk）
read_json_string() {
  _file="$1"
  _key="$2"
  if [ ! -f "$_file" ]; then
    printf '%s' ""
    return 0
  fi
  awk -v k="$_key" '
    BEGIN { pat = "\"" k "\"[[:space:]]*:[[:space:]]*\"" }
    {
      line = $0
      if (match(line, pat)) {
        rest = substr(line, RSTART + RLENGTH)
        out = ""
        esc = 0
        for (i = 1; i <= length(rest); i++) {
          c = substr(rest, i, 1)
          if (esc) {
            out = out c
            esc = 0
          } else if (c == "\\") {
            esc = 1
          } else if (c == "\"") {
            print out
            exit
          } else {
            out = out c
          }
        }
      }
    }
  ' "$_file" | head -n 1
}

# JSON 字符串转义
json_escape() {
  printf '%s' "$1" | awk '
    BEGIN { ORS = "" }
    {
      gsub(/\\/, "\\\\")
      gsub(/"/, "\\\"")
      gsub(/\r/, "")
      if (NR > 1) printf "\\n"
      printf "%s", $0
    }
  '
}

# SemVer 2.0.0 严格版本号比较：输出 1 (a>b) / 0 (a==b) / -1 (a<b)
semver_cmp() {
  awk -v rawA="${1:-0.0.0}" -v rawB="${2:-0.0.0}" '
    function norm(v) {
      sub(/^[vV]/, "", v)
      sub(/\+.*$/, "", v)
      if (v == "") v = "0.0.0"
      return v
    }
    BEGIN {
      a = norm(rawA); b = norm(rawB)
      if (a == b) { print 0; exit }
      ia = index(a, "-"); ib = index(b, "-")
      ca = (ia > 0) ? substr(a, 1, ia - 1) : a
      pa = (ia > 0) ? substr(a, ia + 1) : ""
      cb = (ib > 0) ? substr(b, 1, ib - 1) : b
      pb = (ib > 0) ? substr(b, ib + 1) : ""
      split(ca, na, "."); split(cb, nb, ".")
      for (i = 1; i <= 3; i++) {
        va = int(na[i] + 0); vb = int(nb[i] + 0)
        if (va > vb) { print 1; exit }
        if (va < vb) { print -1; exit }
      }
      if (pa == "" && pb == "") { print 0; exit }
      if (pa == "" && pb != "") { print 1; exit }
      if (pa != "" && pb == "") { print -1; exit }
      ka = split(pa, sa, "."); kb = split(pb, sb, ".")
      k = (ka > kb) ? ka : kb
      for (i = 1; i <= k; i++) {
        if (i > ka) { print -1; exit }
        if (i > kb) { print 1; exit }
        xa = sa[i]; xb = sb[i]
        da = (xa ~ /^[0-9]+$/); db = (xb ~ /^[0-9]+$/)
        if (da && db) {
          if (int(xa) > int(xb)) { print 1; exit }
          if (int(xa) < int(xb)) { print -1; exit }
        } else if (da && !db) {
          print -1; exit
        } else if (!da && db) {
          print 1; exit
        } else {
          if (xa > xb) { print 1; exit }
          if (xa < xb) { print -1; exit }
        }
      }
      print 0; exit
    }
  '
}

is_valid_release_dir() {
  _dir="$1"
  [ -n "$_dir" ] &&
    [ -f "${_dir}/pb_public/index.html" ] &&
    [ -f "${_dir}/pb_hooks/main.pb.js" ] &&
    [ -d "${_dir}/pb_migrations" ]
}

write_state_json() {
  _active="$1"
  _prev="$2"
  _base_img="$3"
  _source="$4"
  _result="$5"
  _failed_ver="$6"
  _err_msg="$7"
  _backup="$8"
  _now="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  _tmp="${STATE_FILE}.tmp.$$"
  cat > "$_tmp" <<EOF
{
  "activeVersion": "$(json_escape "$_active")",
  "previousVersion": "$(json_escape "$_prev")",
  "baseImageVersion": "$(json_escape "$_base_img")",
  "source": "$(json_escape "$_source")",
  "lastResult": "$(json_escape "$_result")",
  "failedVersion": "$(json_escape "$_failed_ver")",
  "lastError": "$(json_escape "$_err_msg")",
  "backupFile": "$(json_escape "$_backup")",
  "updatedAt": "${_now}"
}
EOF
  mv "$_tmp" "$STATE_FILE"
}

prune_old_releases() {
  _keep1="$1"
  _keep2="$2"
  if [ ! -d "$RELEASES_DIR" ]; then
    return 0
  fi
  _count=0
  for _entry in $(ls -1t "$RELEASES_DIR" 2>/dev/null || true); do
    if [ "$_entry" = "$_keep1" ] || [ "$_entry" = "$_keep2" ]; then
      continue
    fi
    _count=$((_count + 1))
    if [ "$_count" -gt 2 ]; then
      rm -rf "${RELEASES_DIR:?}/${_entry}" 2>/dev/null || true
    fi
  done
}

if [ -d "${DEFAULTS_DIR}/pb_hooks" ]; then
  BASE_DIR="$DEFAULTS_DIR"
else
  BASE_DIR="$LEGACY_ROOT"
fi

IMAGE_VERSION="$(read_json_string "${BASE_DIR}/version.json" "version")"
if [ -z "$IMAGE_VERSION" ]; then
  IMAGE_VERSION="1.0.0"
fi

SHUTTING_DOWN=0
PB_PID=""
LOOP_SEQ=0

handle_shutdown() {
  SHUTTING_DOWN=1
  if [ -n "$PB_PID" ] && kill -0 "$PB_PID" 2>/dev/null; then
    echo "[ktab-supervisor] 收到容器停止信号，正在优雅关闭 PocketBase (PID=${PB_PID})..."
    kill -TERM "$PB_PID" 2>/dev/null || true
    wait "$PB_PID" 2>/dev/null || true
  fi
  rm -f "$PID_FILE" 2>/dev/null || true
  exit 0
}

trap handle_shutdown TERM INT HUP

while [ "$SHUTTING_DOWN" -eq 0 ]; do
  LOOP_SEQ=$((LOOP_SEQ + 1))
  rm -f "$RESTART_FLAG" 2>/dev/null || true

  STATE_ACTIVE="$(read_json_string "$STATE_FILE" "activeVersion")"
  STATE_PREV="$(read_json_string "$STATE_FILE" "previousVersion")"
  STATE_BASE_IMG="$(read_json_string "$STATE_FILE" "baseImageVersion")"

  IS_PENDING_SWITCH=0
  TARGET_VER=""
  PREV_VER=""
  BACKUP_FILE=""
  ACTIVE_DIR="$BASE_DIR"
  ACTIVE_VERSION="$IMAGE_VERSION"
  ACTIVE_SOURCE="image"

  if [ -f "$PENDING_FILE" ]; then
    TARGET_VER="$(read_json_string "$PENDING_FILE" "targetVersion")"
    PREV_VER="$(read_json_string "$PENDING_FILE" "previousVersion")"
    BACKUP_FILE="$(read_json_string "$PENDING_FILE" "backupFile")"

    CANDIDATE_DIR="${RELEASES_DIR}/${TARGET_VER}"
    CANDIDATE_SOURCE="ota"
    if [ "$TARGET_VER" = "$IMAGE_VERSION" ] && is_valid_release_dir "$BASE_DIR"; then
      CANDIDATE_DIR="$BASE_DIR"
      CANDIDATE_SOURCE="image"
    fi

    if [ -n "$TARGET_VER" ] && is_valid_release_dir "$CANDIDATE_DIR"; then
      ACTIVE_DIR="$CANDIDATE_DIR"
      ACTIVE_VERSION="$TARGET_VER"
      ACTIVE_SOURCE="$CANDIDATE_SOURCE"
      IS_PENDING_SWITCH=1
      echo "[ktab-supervisor] 正在热切换至版本 v${ACTIVE_VERSION} (${ACTIVE_DIR})..."
    else
      echo "[ktab-supervisor] 待切换版本目录无效 (${TARGET_VER})，忽略并恢复当前可用版本"
      FALLBACK_VER="${PREV_VER:-${STATE_ACTIVE:-$IMAGE_VERSION}}"
      rm -f "$PENDING_FILE"
      write_state_json "$FALLBACK_VER" "" "$IMAGE_VERSION" "image" "rolled_back" "$TARGET_VER" \
        "待切换版本 v${TARGET_VER} 文件不完整，已保持 v${FALLBACK_VER}" "$BACKUP_FILE"
      STATE_ACTIVE="$FALLBACK_VER"
    fi
  fi

  if [ "$IS_PENDING_SWITCH" -eq 0 ]; then
    if [ -n "$STATE_ACTIVE" ]; then
      # 若用户手动拉取了更高版本的 Docker 镜像（且非基于当前镜像主动回滚），自动升级采用镜像内置新版本
      if [ "$IMAGE_VERSION" != "$STATE_BASE_IMG" ] && [ "$(semver_cmp "$IMAGE_VERSION" "$STATE_ACTIVE")" = "1" ]; then
        echo "[ktab-supervisor] 检测到新 Docker 镜像版本 v${IMAGE_VERSION} 高于本地 OTA v${STATE_ACTIVE}，自动采用镜像内置版本"
        ACTIVE_DIR="$BASE_DIR"
        ACTIVE_VERSION="$IMAGE_VERSION"
        ACTIVE_SOURCE="image"
        write_state_json "$IMAGE_VERSION" "$STATE_ACTIVE" "$IMAGE_VERSION" "image" "ok" "" "" ""
      elif [ "$STATE_ACTIVE" = "$IMAGE_VERSION" ] && is_valid_release_dir "$BASE_DIR"; then
        ACTIVE_DIR="$BASE_DIR"
        ACTIVE_VERSION="$IMAGE_VERSION"
        ACTIVE_SOURCE="image"
      elif is_valid_release_dir "${RELEASES_DIR}/${STATE_ACTIVE}"; then
        ACTIVE_DIR="${RELEASES_DIR}/${STATE_ACTIVE}"
        ACTIVE_VERSION="$STATE_ACTIVE"
        ACTIVE_SOURCE="ota"
      else
        ACTIVE_DIR="$BASE_DIR"
        ACTIVE_VERSION="$IMAGE_VERSION"
        ACTIVE_SOURCE="image"
      fi
    fi
  fi

  BOOT_ID="boot-$(date +%s)-$$-${LOOP_SEQ}"
  export KTAB_SUPERVISED="1"
  export KTAB_BOOT_ID="$BOOT_ID"
  export KTAB_ACTIVE_VERSION="$ACTIVE_VERSION"
  export KTAB_IMAGE_VERSION="$IMAGE_VERSION"
  export KTAB_ACTIVE_SOURCE="$ACTIVE_SOURCE"
  export KTAB_ACTIVE_DIR="$ACTIVE_DIR"
  export KTAB_PB_PID_FILE="$PID_FILE"

  echo "[ktab-supervisor] 启动 PocketBase v${ACTIVE_VERSION} (source=${ACTIVE_SOURCE}, bootId=${BOOT_ID})"
  "$PB_BIN" serve \
    --http="$HTTP_ADDR" \
    --dir="$DATA_DIR" \
    --publicDir="${ACTIVE_DIR}/pb_public" \
    --hooksDir="${ACTIVE_DIR}/pb_hooks" \
    --migrationsDir="${ACTIVE_DIR}/pb_migrations" &
  PB_PID=$!
  printf '%s\n' "$PB_PID" > "$PID_FILE"

  # 热切换版本时执行 8 秒健康探针门控，失败立即自动回滚上一可用版本
  if [ "$IS_PENDING_SWITCH" -eq 1 ]; then
    HEALTH_OK=0
    ATTEMPT=0
    while [ "$ATTEMPT" -lt "$HEALTH_RETRIES" ]; do
      ATTEMPT=$((ATTEMPT + 1))
      sleep "$HEALTH_INTERVAL"
      if [ "$SHUTTING_DOWN" -eq 1 ]; then
        break
      fi
      if ! kill -0 "$PB_PID" 2>/dev/null; then
        echo "[ktab-supervisor] 版本 v${ACTIVE_VERSION} 进程启动后异常退出"
        break
      fi
      if curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1 && kill -0 "$PB_PID" 2>/dev/null; then
        HEALTH_OK=1
        break
      fi
    done

    if [ "$SHUTTING_DOWN" -eq 1 ]; then
      handle_shutdown
    fi

    if [ "$HEALTH_OK" -eq 1 ]; then
      echo "[ktab-supervisor] 版本 v${ACTIVE_VERSION} 健康自检通过！"
      rm -f "$PENDING_FILE"
      write_state_json "$ACTIVE_VERSION" "$PREV_VER" "$IMAGE_VERSION" "$ACTIVE_SOURCE" "ok" "" "" "$BACKUP_FILE"
      prune_old_releases "$ACTIVE_VERSION" "$PREV_VER"
    else
      echo "[ktab-supervisor] 版本 v${ACTIVE_VERSION} 健康自检未通过，正在自动回滚..."
      if kill -0 "$PB_PID" 2>/dev/null; then
        kill -TERM "$PB_PID" 2>/dev/null || true
        sleep 1
        kill -KILL "$PB_PID" 2>/dev/null || true
      fi
      set +e
      wait "$PB_PID" 2>/dev/null
      set -e
      PB_PID=""
      rm -f "$PID_FILE" "$PENDING_FILE"

      FALLBACK_VER="${PREV_VER:-$IMAGE_VERSION}"
      if [ "$FALLBACK_VER" != "$IMAGE_VERSION" ] && ! is_valid_release_dir "${RELEASES_DIR}/${FALLBACK_VER}"; then
        FALLBACK_VER="$IMAGE_VERSION"
      fi
      FALLBACK_SRC="ota"
      if [ "$FALLBACK_VER" = "$IMAGE_VERSION" ]; then
        FALLBACK_SRC="image"
      fi
      write_state_json "$FALLBACK_VER" "" "$IMAGE_VERSION" "$FALLBACK_SRC" "rolled_back" "$ACTIVE_VERSION" \
        "新版本 v${ACTIVE_VERSION} 启动健康自检未通过，守护进程已自动回滚至 v${FALLBACK_VER}" "$BACKUP_FILE"
      continue
    fi
  fi

  set +e
  wait "$PB_PID"
  EXIT_CODE=$?
  set -e
  PB_PID=""
  rm -f "$PID_FILE" 2>/dev/null || true

  if [ "$SHUTTING_DOWN" -eq 1 ]; then
    exit 0
  fi

  if [ -f "$PENDING_FILE" ] || [ -f "$RESTART_FLAG" ]; then
    echo "[ktab-supervisor] 捕获到在线热重启信号，正在无缝拉起目标进程..."
    continue
  fi

  if [ "${KTAB_EXIT_ON_CRASH:-0}" = "1" ]; then
    exit "$EXIT_CODE"
  fi

  echo "[ktab-supervisor] PocketBase 异常退出 (code=${EXIT_CODE})，1 秒后自动拉起恢复..."
  sleep 1
done
