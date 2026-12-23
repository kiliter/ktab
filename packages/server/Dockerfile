# syntax=docker/dockerfile:1
# ktab 单容器 PocketBase 镜像（不内置 Caddy，由宿主机 Lucky 负责反代与 HTTPS SSL）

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

RUN apk add --no-cache ca-certificates tzdata curl \
    && mkdir -p /pb/pb_data /pb/pb_public /pb/pb_hooks /pb/pb_migrations

COPY --from=downloader /usr/local/bin/pocketbase /usr/local/bin/pocketbase
COPY pb_hooks /pb/pb_hooks
COPY pb_migrations /pb/pb_migrations

WORKDIR /pb

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8090/api/health > /dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--publicDir=/pb/pb_public", "--hooksDir=/pb/pb_hooks", "--migrationsDir=/pb/pb_migrations"]
