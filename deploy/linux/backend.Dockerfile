FROM debian:trixie-slim
COPY --chmod=755 catyq /usr/local/bin/catyq
RUN install -d -o 10001 -g 10001 -m 700 /data && catyq --version
ENV BIND=0.0.0.0:8787 CATYQ_DB=/data/catyq.sqlite
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/catyq"]
