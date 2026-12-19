FROM node:24-bookworm-slim AS web
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ .
RUN npm run build

FROM rust:1-bookworm AS server
WORKDIR /src
COPY backend/ .
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/src/target cargo build --release --locked -p catyq-app -j 4 && cp target/release/catyq-app /catyq

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=server /catyq /usr/local/bin/catyq
COPY --from=web /web/out-v2 /app/web
ENV WEB_DIR=/app/web BIND=0.0.0.0:8787
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/catyq"]