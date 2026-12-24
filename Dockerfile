# syntax=docker/dockerfile:1
# ==============================================================================
# ktab 一体化单容器生产镜像（多阶段构建 + 容器内进程守护与在线 OTA 热更新）
# 严格遵循单容器 PocketBase + 宿主机 Lucky 反向代理规范（严禁内置 Caddy / Nginx）
# ==============================================================================

ARG PB_VERSION=0.25.9
ARG KTAB_VERSION=1.2.11
ARG KTAB_COMMIT=

# Stage 1: 构建 @ktab/shared 与 @ktab/web 前端静态产物 + 生成 version.json
FROM node:22-alpine AS web-builder
ARG KTAB_VERSION
ARG KTAB_COMMIT

RUN corepack enable && corepack prepare pnpm@10.6.5 --activate

WORKDIR /build

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/web/package.json ./packages/web/package.json
COPY packages/extension/package.json ./packages/extension/package.json
COPY packages/cf-worker/package.json ./packages/cf-worker/package.json

RUN pnpm install --frozen-lockfile || pnpm install --no-frozen-lockfile

COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY packages/extension ./packages/extension
COPY packages/web ./packages/web
COPY scripts/pack-extension-zip.mjs ./scripts/pack-extension-zip.mjs
COPY scripts/write-version-json.mjs ./scripts/write-version-json.mjs

RUN --mount=type=bind,target=/ctx,readonly \
    pnpm --filter @ktab/shared build \
    && pnpm --filter ./packages/extension build \
    && node scripts/pack-extension-zip.mjs \
    && pnpm --filter ./packages/web build \
    && node scripts/write-version-json.mjs \
       --version "${KTAB_VERSION}" \
       --commit "${KTAB_COMMIT}" \
       --git-dir /ctx/.git \
       --out /build/version.json \
       --out /build/packages/web/dist/version.json

# Stage 2: 按目标架构下载官方静态编译 PocketBase 单二进制
FROM alpine:3.21 AS pb-downloader
ARG PB_VERSION
ARG TARGETARCH

RUN apk add --no-cache ca-certificates curl unzip \
    && ARCH="${TARGETARCH:-amd64}" \
    && case "${ARCH}" in \
        amd64|x86_64) PB_ARCH="amd64" ;; \
        arm64|aarch64) PB_ARCH="arm64" ;; \
        armv7) PB_ARCH="armv7" ;; \
        *) echo "Unsupported architecture: ${ARCH}" && exit 1 ;; \
       esac \
    && curl -fsSL "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${PB_ARCH}.zip" -o /tmp/pb.zip \
    && unzip /tmp/pb.zip pocketbase -d /usr/local/bin/ \
    && chmod +x /usr/local/bin/pocketbase \
    && rm -f /tmp/pb.zip

# Stage 3: 极简运行时镜像（内置黄金基线 /pb/defaults 与免 docker.sock 守护器 /pb/entrypoint.sh）
FROM alpine:3.21

LABEL org.opencontainers.image.title="ktab" \
      org.opencontainers.image.description="Local-First spatial crystal-gold New Tab workbench with single-container PocketBase & OTA online update" \
      org.opencontainers.image.source="https://github.com/kiliter/ktab"

RUN apk add --no-cache ca-certificates tzdata curl tar \
    && mkdir -p /pb/pb_data /pb/defaults/pb_public /pb/defaults/pb_hooks /pb/defaults/pb_migrations

COPY --from=pb-downloader /usr/local/bin/pocketbase /usr/local/bin/pocketbase
COPY --from=web-builder /build/packages/web/dist /pb/defaults/pb_public
COPY --from=web-builder /build/version.json /pb/defaults/version.json
COPY packages/server/pb_hooks /pb/defaults/pb_hooks
COPY packages/server/pb_migrations /pb/defaults/pb_migrations
COPY packages/server/entrypoint.sh /pb/entrypoint.sh

RUN chmod +x /pb/entrypoint.sh

WORKDIR /pb

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8090/api/health > /dev/null || exit 1

ENTRYPOINT ["/pb/entrypoint.sh"]
CMD ["serve"]
