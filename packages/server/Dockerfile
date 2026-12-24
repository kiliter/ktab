# syntax=docker/dockerfile:1
# ktab 单容器 PocketBase 服务端镜像（当仅在 packages/server 目录构建且已同步 pb_public 时使用；
# 完整前后端一体化构建推荐使用仓库根目录 Dockerfile）

ARG PB_VERSION=0.25.9

FROM alpine:3.21 AS downloader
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

FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata curl tar \
    && mkdir -p /pb/pb_data /pb/defaults/pb_public /pb/defaults/pb_hooks /pb/defaults/pb_migrations

COPY --from=downloader /usr/local/bin/pocketbase /usr/local/bin/pocketbase
COPY pb_public /pb/defaults/pb_public
COPY pb_hooks /pb/defaults/pb_hooks
COPY pb_migrations /pb/defaults/pb_migrations
COPY version.json /pb/defaults/version.json
COPY entrypoint.sh /pb/entrypoint.sh

RUN chmod +x /pb/entrypoint.sh

WORKDIR /pb

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8090/api/health > /dev/null || exit 1

ENTRYPOINT ["/pb/entrypoint.sh"]
CMD ["serve"]
