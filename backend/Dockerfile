FROM rust:1-bookworm AS build
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/src/target cargo build --release --locked -p catyq-app -j 4 && cp target/release/catyq-app /catyq

FROM debian:bookworm-slim
COPY --from=build /catyq /usr/local/bin/catyq
RUN install -d -o 10001 -g 10001 -m 700 /data
ENV BIND=0.0.0.0:8787 CATYQ_DB=/data/catyq.sqlite
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/catyq"]
